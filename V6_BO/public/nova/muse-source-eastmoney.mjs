// muse-source-eastmoney.mjs — 东方财富公开行情接口隔离适配器（只读）
//
// 背景与红线（2026-12-19 周末核查）：
// - push2 曾出现风控 502/404；push2ex 涨停池曾成功；f22 涨速窗口未标定；
//   主力/超大/大/中/小四档为厂商计算口径（分档阈值未在本适配器内核实）。
// - 禁止绕 IP 风控、禁止换编号镜像/push2delay 等域名规避：本文件只硬编码
//   三个规范服务域名（push2=实时列表/分钟资金、push2his=历史日资金、
//   push2ex=盘口/板块异动），失败即明确判“不可用”，不重试、不换域名、
//   不返回空数组冒充“无数据”、不填零冒充缺失。
// - data:null 是东财软限流的已知形态之一，与未知代码不可区分，一律判不可用。
// - 限频：全客户端串行队列 + 最小间隔（默认 1200ms），无并发；风控状态码
//   （403/404/429/502/503）触发该域名熔断冷却（默认 10 分钟，期内不再发请求）。
// - 单位：价格 元、涨跌幅/涨速/5分钟涨跌/换手/振幅 %、成交量 手、
//   成交额/市值/资金净额 元、量比 无量纲。缺失（'-'/'--'/''/null）一律 null。
//   例外：push2ex 板块异动 zjl 原始单位为万元（2026-12-19 对账确证，
//   见 BOARD_ZJL_UNIT），解析时保留 raw 并另给 mainNetYuan=raw*10000。

import { payloadRejection } from './muse-wiring-state.mjs';
export const EASTMONEY_HOSTS = Object.freeze({
  push2: 'https://push2.eastmoney.com',
  push2his: 'https://push2his.eastmoney.com',
  push2ex: 'https://push2ex.eastmoney.com',
});

export class EastMoneyUnavailableError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'EastMoneyUnavailableError';
    this.code = details.code ?? 'EASTMONEY_UNAVAILABLE';
    this.host = details.host ?? null;
    this.status = details.status ?? null;
    this.partialCount = details.partialCount ?? null;
    // failover 语义：调用方应切换到其它数据源或明确展示不可用；
    // 本适配器绝不用空数据/旧数据/零值冒充东财结果。
    this.available = false;
    this.failover = 'unavailable';
  }
}

/** 把不可用错误转成显式信封（data 恒为 null，绝不冒充空结果）。 */
export function unavailableResult(err) {
  return {
    ok: false,
    source: 'eastmoney',
    available: false,
    data: null,
    reason: err?.message ?? String(err),
    code: err?.code ?? 'EASTMONEY_UNAVAILABLE',
    host: err?.host ?? null,
    status: err?.status ?? null,
  };
}

// clist 字段元数据：unit 为原始单位；vendor=true 表示厂商计算口径。
export const CLIST_FIELD_META = Object.freeze({
  f1: { name: '序号', unit: null },
  f2: { name: '最新价', unit: 'CNY' },
  f3: { name: '涨跌幅', unit: '%' },
  f4: { name: '涨跌额', unit: 'CNY' },
  f5: { name: '成交量', unit: '手' },
  f6: { name: '成交额', unit: 'CNY' },
  f7: { name: '振幅', unit: '%' },
  f8: { name: '换手率', unit: '%' },
  f9: { name: '市盈率(动态)', unit: 'ratio' },
  f10: { name: '量比', unit: 'ratio', vendor: true },
  f11: { name: '5分钟涨跌', unit: '%', vendor: true },
  f12: { name: '代码', unit: null },
  f13: { name: '市场标识', unit: null },
  f14: { name: '名称', unit: null },
  f15: { name: '最高', unit: 'CNY' },
  f16: { name: '最低', unit: 'CNY' },
  f17: { name: '今开', unit: 'CNY' },
  f18: { name: '昨收', unit: 'CNY' },
  f20: { name: '总市值', unit: 'CNY' },
  f21: { name: '流通市值', unit: 'CNY' },
  // f22 涨速：窗口长度未经盘中标定（不得当作 1 分钟或 5 分钟涨幅使用）。
  f22: { name: '涨速', unit: '%', vendor: true, window: 'uncalibrated' },
  f23: { name: '市净率', unit: 'ratio' },
  f24: { name: '60日涨跌幅', unit: '%' },
  f25: { name: '年初至今涨跌幅', unit: '%' },
  f62: { name: '主力净流入', unit: 'CNY', vendor: true },
  f66: { name: '超大单净流入', unit: 'CNY', vendor: true },
  f69: { name: '超大单净占比', unit: '%', vendor: true },
  f72: { name: '大单净流入', unit: 'CNY', vendor: true },
  f75: { name: '大单净占比', unit: '%', vendor: true },
  f78: { name: '中单净流入', unit: 'CNY', vendor: true },
  f81: { name: '中单净占比', unit: '%', vendor: true },
  f84: { name: '小单净流入', unit: 'CNY', vendor: true },
  f87: { name: '小单净占比', unit: '%', vendor: true },
  f104: { name: '上涨家数', unit: 'count' },
  f105: { name: '下跌家数', unit: 'count' },
  f184: { name: '主力净占比', unit: '%', vendor: true },
});

export const CLIST_DEFAULT_FIELDS =
  'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13,f14,f15,f16,f17,f18,' +
  'f20,f21,f22,f23,f24,f25,f62,f66,f69,f72,f75,f78,f81,f84,f87,f184';

// 全市场沪深 A 股（主板+创业板+科创板）；北交所不在此 fs 内，需单独口径。
export const FS_ALL_A = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23';
export const FS_BOARD = Object.freeze({
  region: 'm:90+t:1',
  industry: 'm:90+t:2',
  concept: 'm:90+t:3',
});

// 个股盘口异动类型码（仅收录已交叉核对的上行类；未知码标签为 null，不臆测）。
export const STOCK_CHANGE_TYPES = Object.freeze({
  8193: '有大买盘',
  8194: '竞价上涨',
  8195: '高开5日线',
  8196: '向上缺口',
  8197: '60日新高',
  8198: '60日大幅上涨',
  8201: '火箭发射',
  8202: '快速反弹',
  8203: '大笔买入',
  8204: '封涨停板',
  8205: '打开跌停板',
});

const num = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '' || s === '-' || s === '--') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const str = (v) => (v === null || v === undefined || v === '-' ? null : String(v));

/** 沪深代码 -> secid；北交所等不臆测市场号，要求调用方显式传 secid。 */
export function codeToSecid(code) {
  const c = String(code).trim();
  if (!/^\d{6}$/.test(c)) throw new TypeError(`invalid A-share code: ${code}`);
  if (/^(60|68|90)/.test(c)) return `1.${c}`; // 上交所
  if (/^(00|30|20)/.test(c)) return `0.${c}`; // 深交所
  throw new TypeError(`cannot infer secid market for ${c}; pass explicit secid`);
}

export function parseClistRow(r) {
  return {
    code: str(r.f12),
    name: str(r.f14),
    market: num(r.f13),
    price: num(r.f2),
    pct: num(r.f3),
    change: num(r.f4),
    volumeHands: num(r.f5),
    amountYuan: num(r.f6),
    amplitudePct: num(r.f7),
    turnoverPct: num(r.f8),
    peDynamic: num(r.f9),
    volumeRatio: num(r.f10),
    fiveMinPct: num(r.f11),
    high: num(r.f15),
    low: num(r.f16),
    open: num(r.f17),
    prevClose: num(r.f18),
    totalMktCapYuan: num(r.f20),
    floatMktCapYuan: num(r.f21),
    speedPct: num(r.f22),
    speedWindow: 'uncalibrated', // f22 窗口未标定，禁止按固定分钟数解释
    pb: num(r.f23),
    pct60d: num(r.f24),
    pctYtd: num(r.f25),
    // 以下均为厂商分档计算（主力=超大+大 为厂商口径，分档阈值未核实）
    mainNetYuan: num(r.f62),
    mainNetPct: num(r.f184),
    superLargeNetYuan: num(r.f66),
    superLargeNetPct: num(r.f69),
    largeNetYuan: num(r.f72),
    largeNetPct: num(r.f75),
    mediumNetYuan: num(r.f78),
    mediumNetPct: num(r.f81),
    smallNetYuan: num(r.f84),
    smallNetPct: num(r.f87),
    upCount: num(r.f104),
    downCount: num(r.f105),
    vendorCalculated: ['f10', 'f11', 'f22', 'f62', 'f66', 'f72', 'f78', 'f84'],
    raw: r,
  };
}

export function parseClist(json) {
  if (payloadRejection(json)) throw new EastMoneyUnavailableError('clist: payload-rejected', { code: 'EASTMONEY_PAYLOAD_REJECTED' });
  const data = json?.data;
  if (!data || !Array.isArray(data.diff)) {
    throw new EastMoneyUnavailableError('clist: data.diff missing (soft-limit or schema change)', {
      code: 'EASTMONEY_EMPTY_DATA',
    });
  }
  return { total: num(data.total), rows: data.diff.map(parseClistRow) };
}

// fflow klines 每行逗号拼接，列序（fields2=f51..）：
// 时间,主力净额,小单净额,中单净额,大单净额,超大单净额,
// [主力净占比,小单净占比,中单净占比,大单净占比,超大单净占比,收盘价,涨跌幅,...]
// 金额单位 元、占比 %；分钟线通常只回前 6 列。超出已核实列序的尾列只留 raw。
export function parseFundFlow(json) {
  if (payloadRejection(json)) throw new EastMoneyUnavailableError('fflow: payload-rejected', { code: 'EASTMONEY_PAYLOAD_REJECTED' });
  const data = json?.data;
  if (!data || !Array.isArray(data.klines)) {
    throw new EastMoneyUnavailableError('fflow: data.klines missing (soft-limit or schema change)', {
      code: 'EASTMONEY_EMPTY_DATA',
    });
  }
  const rows = data.klines.map((line) => {
    const c = String(line).split(',');
    return {
      time: c[0] ?? null, // 分钟: 'YYYY-MM-DD HH:MM'；日: 'YYYY-MM-DD'（北京时间）
      mainNetYuan: num(c[1]),
      smallNetYuan: num(c[2]),
      mediumNetYuan: num(c[3]),
      largeNetYuan: num(c[4]),
      superLargeNetYuan: num(c[5]),
      mainNetPct: num(c[6]),
      smallNetPct: num(c[7]),
      mediumNetPct: num(c[8]),
      largeNetPct: num(c[9]),
      superLargeNetPct: num(c[10]),
      close: num(c[11]),
      pct: num(c[12]),
      columnsPresent: c.length,
      vendorCalculated: true, // 四档分档为厂商计算
      raw: line,
    };
  });
  return { code: str(data.code), name: str(data.name), rows };
}

// data.dt 形如 20261218150000（北京时间）-> ISO；无 dt 时 null，不臆造时点。
export function parseDt(dt) {
  const s = String(dt ?? '');
  if (!/^\d{14}$/.test(s)) return null;
  return `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T${s.slice(8,10)}:${s.slice(10,12)}:${s.slice(12,14)}+08:00`;
}

// getAllStockChanges: data{dt,tc,allstock[{tm,c,m,n,t,i}]}
// tm=HHMMSS 整数；m=市场号；i 为逗号三段原文（如 '0.039581,8.93000,0.039581'，
// 中段疑似价格、两端疑似比例），未逐类型标定前只拆段保留，不赋单位。
export function parseStockChanges(json) {
  if (payloadRejection(json)) throw new EastMoneyUnavailableError('stockChanges: payload-rejected', { code: 'EASTMONEY_PAYLOAD_REJECTED' });
  const data = json?.data;
  if (!data || !Array.isArray(data.allstock)) {
    throw new EastMoneyUnavailableError('stockChanges: data.allstock missing', {
      code: 'EASTMONEY_EMPTY_DATA',
    });
  }
  return {
    total: num(data.tc),
    asOf: parseDt(data.dt),
    rows: data.allstock.map((r) => {
      const tm = String(r.tm ?? '').padStart(6, '0');
      return {
        code: str(r.c),
        name: str(r.n),
        market: num(r.m),
        time: /^\d{6}$/.test(tm) ? `${tm.slice(0,2)}:${tm.slice(2,4)}:${tm.slice(4,6)}` : null,
        type: num(r.t),
        typeLabel: STOCK_CHANGE_TYPES[r.t] ?? null,
        infoRaw: r.i ?? null,
        infoParts: typeof r.i === 'string' ? r.i.split(',').map(num) : null,
        raw: r,
      };
    }),
  };
}

// getAllBKChanges（须带 pageindex/pagesize，缺失回 data:null，2026-12-19 实测）:
// data{dt,tc,allbk[{c:BK码,m:90,n:板块名,u:涨跌幅字符串,zjl:主力净流入,
// ct:异动总次数,ms:{c,m,n,t}主力净流入最大股,ydl:[{t,ct}]异动类型分布}]}
// 字段曾改名 bkn/bkz/bkj/bkc -> n/u/zjl/ct、bkdf -> ydl，旧名保留兜底。
//
// zjl 单位对账（2026-12-19，任务19）：zjl 原始单位=万元，u=涨跌幅 %。
// 证据：2026-12-18 收盘 push2ex（dt=15:00）12 个概念板块 zjl/10000（亿）
// 与同日东财 clist 概念榜 f62（元）公开记录逐项吻合，差 <0.005 亿
// （参照值保留 2 位小数亿元的舍入内），涨跌幅亦逐项一致；样本见
// BOARD_ZJL_UNIT.evidence。本机 push2 当日回 502、push2his 网络失败，
// 故参照取公开记录而非本机直连 clist；口径同为东财厂商主力（超大+大）。
// 旧字段 bkj 未参与对账：仅 bkj 时不套用万元换算，单位保持 unknown。
// 上游若再改单位，reconcileBoardZjlUnit 以 clist f62 参照检出冲突并
// 剥离 mainNetYuan（raw 保留），绝不静默按旧倍率出数。
export const BOARD_ZJL_UNIT = Object.freeze({
  rawUnit: 'wan-yuan', // 万元
  scaleToYuan: 10000,
  reconciledOn: '2026-12-19',
  reference: 'eastmoney clist concept-board f62 (CNY), 2026-12-18 close',
  // [板块码, 板块名, zjl(万元), clist f62 参照(亿元, 2位小数), 涨跌幅%]
  evidence: Object.freeze([
    ['BK0596', '融资融券', -3556528.128, -355.65, -0.86],
    ['BK0804', '深股通', -2069160.9856, -206.92, -0.83],
    ['BK1090', '机器人概念', -1543593.9328, -154.36, -1.55],
    ['BK0854', '华为概念', -1372113.024, -137.21, -1.37],
    ['BK0714', '5G概念', -1131978.3168, -113.20, -1.60],
    ['BK0900', '新能源车', -1106383.8976, -110.64, -1.37],
    ['BK1184', '人形机器人', -918053.0432, -91.81, -2.33],
    ['BK1128', 'CPO概念', -862828.5184, -86.28, -2.44],
    ['BK1193', '海南自贸', 87852.1536, 8.79, 1.88],
    ['BK0577', '核能核电', 83610.9568, 8.36, -0.06],
    ['BK0485', '旅游酒店', 63022.848, 6.30, 1.70],
    ['BK1024', '绿色电力', 61976.504, 6.20, 0.34],
  ].map((r) => Object.freeze(r))),
});
export function parseBoardChanges(json) {
  if (payloadRejection(json)) throw new EastMoneyUnavailableError('boardChanges: payload-rejected', { code: 'EASTMONEY_PAYLOAD_REJECTED' });
  const data = json?.data;
  const list = data?.allbk;
  if (!data || !Array.isArray(list)) {
    throw new EastMoneyUnavailableError('boardChanges: data.allbk missing', {
      code: 'EASTMONEY_EMPTY_DATA',
    });
  }
  return {
    total: num(data.tc),
    asOf: parseDt(data.dt),
    rows: list.map((r) => {
      const zjl = num(r.zjl);
      const mainNetRaw = zjl ?? num(r.bkj);
      const reconciled = zjl !== null;
      return {
      boardCode: str(r.c),
      market: num(r.m),
      boardName: str(r.n ?? r.bkn),
      pct: num(r.u ?? r.bkz), // %（与 clist f3 对账一致）
      pctRaw: num(r.u ?? r.bkz),
      mainNetRaw, // zjl 原值，单位万元（旧字段 bkj 时单位未对账）
      mainNetWanYuan: reconciled ? zjl : null,
      mainNetYuan: reconciled ? zjl * BOARD_ZJL_UNIT.scaleToYuan : null,
      mainNetUnit: reconciled ? BOARD_ZJL_UNIT.rawUnit : 'unknown',
      mainNetScaleToYuan: reconciled ? BOARD_ZJL_UNIT.scaleToYuan : null,
      unitStatus: reconciled ? 'reconciled-2026-12-19' : 'unreconciled-legacy-field',
      changeCount: num(r.ct ?? r.bkc),
      topStock: r.ms ? { code: str(r.ms.c), market: num(r.ms.m), name: str(r.ms.n), type: num(r.ms.t) } : null,
      distribution: Array.isArray(r.ydl)
        ? r.ydl.map((d) => ({ type: num(d.t), typeLabel: STOCK_CHANGE_TYPES[d.t] ?? null, count: num(d.ct) }))
        : (r.bkdf ?? null),
      raw: r,
      };
    }),
  };
}

// zjl 单位运行时对账守卫：以同快照 clist 板块行（parseClist 输出，
// {code, mainNetYuan(f62,元), pct(f3,%)}；或 {boardCode, mainNetYuan}）
// 为参照，核 zjl*10000 是否仍等于 f62。防上游悄悄改单位/字段语义。
// - usable 对：两边非空、|zjl|>=minAbsRaw（避近零噪声）、涨跌幅双有
//   时差 <=pctTolerance（防拿不同快照/不同板块对账）。
// - 任一 usable 对相对误差 >tolerance（含符号相反）=> conflicting，
//   并报 medianRatio 提示疑似新倍率，但绝不自动改倍率出数。
// - usable <minMatches => insufficient-matches（不判对错）。
export function reconcileBoardZjlUnit(boardRows, referenceRows, opts = {}) {
  const tolerance = opts.tolerance ?? 0.01;
  const minMatches = opts.minMatches ?? 3;
  const minAbsRaw = opts.minAbsRaw ?? 1000; // 万元，即 1000 万元
  const pctTolerance = opts.pctTolerance ?? 0.1;
  const scale = BOARD_ZJL_UNIT.scaleToYuan;
  const refs = new Map();
  for (const r of referenceRows ?? []) {
    const code = r?.boardCode ?? r?.code;
    if (code) refs.set(String(code), r);
  }
  const evidence = [];
  const rejected = [];
  for (const b of boardRows ?? []) {
    const code = b?.boardCode ?? b?.code;
    const ref = code ? refs.get(String(code)) : null;
    if (!ref) continue;
    const raw = num(b.mainNetRaw ?? b.zjl);
    const refYuan = num(ref.mainNetYuan ?? ref.f62);
    if (raw === null || refYuan === null || refYuan === 0) {
      rejected.push({ boardCode: code, reason: 'missing-value' });
      continue;
    }
    if (Math.abs(raw) < minAbsRaw) {
      rejected.push({ boardCode: code, reason: 'below-min-abs-raw' });
      continue;
    }
    const bPct = num(b.pct ?? b.pctRaw);
    const rPct = num(ref.pct);
    if (bPct !== null && rPct !== null && Math.abs(bPct - rPct) > pctTolerance) {
      rejected.push({ boardCode: code, reason: 'pct-mismatch', boardPct: bPct, referencePct: rPct });
      continue;
    }
    evidence.push({
      boardCode: code,
      boardName: b.boardName ?? b.name ?? null,
      zjlRaw: raw,
      referenceYuan: refYuan,
      ratio: refYuan / raw,
      relError: Math.abs(raw * scale - refYuan) / Math.abs(refYuan),
    });
  }
  const ratios = evidence.map((e) => e.ratio).sort((a, b) => a - b);
  const medianRatio = ratios.length
    ? (ratios.length % 2 ? ratios[(ratios.length - 1) / 2]
      : (ratios[ratios.length / 2 - 1] + ratios[ratios.length / 2]) / 2)
    : null;
  const maxRelError = evidence.length ? Math.max(...evidence.map((e) => e.relError)) : null;
  const status = evidence.length < minMatches
    ? 'insufficient-matches'
    : (maxRelError <= tolerance ? 'reconciled' : 'conflicting');
  return {
    status,
    rawUnit: BOARD_ZJL_UNIT.rawUnit,
    expectedScaleToYuan: scale,
    tolerance,
    matched: evidence.length,
    maxRelError,
    medianRatio,
    evidence,
    rejected,
  };
}

// 对账冲突时剥离元值（raw/万元保留、unitStatus 标冲突），其余状态
// 原样返回并标注本批对账结论；不改入参行对象。
export function applyBoardZjlReconciliation(boardRows, reconciliation) {
  if (!reconciliation || reconciliation.status === 'reconciled') {
    return (boardRows ?? []).map((r) => ({ ...r }));
  }
  if (reconciliation.status !== 'conflicting') {
    return (boardRows ?? []).map((r) => ({
      ...r,
      unitStatus: r.mainNetYuan === null ? r.unitStatus : `${r.unitStatus}+batch-${reconciliation.status}`,
    }));
  }
  return (boardRows ?? []).map((r) => ({
    ...r,
    mainNetYuan: null,
    unitStatus: 'conflicting-with-reference',
  }));
}

const RISK_STATUSES = new Set([403, 404, 429, 502, 503]);

export function createEastMoneyClient(opts = {}) {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl required');
  const minIntervalMs = opts.minIntervalMs ?? 1200;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const cooldownMs = opts.cooldownMs ?? 10 * 60 * 1000;
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? ((ms) => new Promise((res) => setTimeout(res, ms)));

  let queue = Promise.resolve();
  let lastStartAt = null;
  const circuitOpenUntil = new Map(); // host -> epoch ms

  async function requestJson(hostKey, path, params) {
    const host = EASTMONEY_HOSTS[hostKey];
    const run = async () => {
      const openUntil = circuitOpenUntil.get(hostKey) ?? 0;
      if (now() < openUntil) {
        throw new EastMoneyUnavailableError(
          `${hostKey} circuit open after risk response; not retrying, no mirror switch`,
          { code: 'EASTMONEY_CIRCUIT_OPEN', host },
        );
      }
      const wait = lastStartAt === null ? 0 : Math.max(0, lastStartAt + minIntervalMs - now());
      if (wait > 0) await sleep(wait);
      lastStartAt = now();
      const url = `${host}${path}?${new URLSearchParams(params).toString()}`;
      let resp;
      try {
        resp = await fetchImpl(url, {
          headers: { Referer: 'https://quote.eastmoney.com/' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        circuitOpenUntil.set(hostKey, now() + cooldownMs);
        throw new EastMoneyUnavailableError(`${hostKey} network error: ${e.message}`, {
          code: 'EASTMONEY_NETWORK',
          host,
        });
      }
      if (!resp.ok) {
        if (RISK_STATUSES.has(resp.status)) {
          circuitOpenUntil.set(hostKey, now() + cooldownMs);
        }
        throw new EastMoneyUnavailableError(
          `${hostKey} HTTP ${resp.status}; unavailable, no retry/no mirror`,
          { code: 'EASTMONEY_HTTP', host, status: resp.status },
        );
      }
      let json;
      try {
        json = await resp.json();
      } catch {
        throw new EastMoneyUnavailableError(`${hostKey} non-JSON response`, {
          code: 'EASTMONEY_BAD_JSON',
          host,
          status: resp.status,
        });
      }
      if (json == null || json.data == null) {
        // 软限流与未知代码不可区分：判不可用，不重试、不当空结果。
        throw new EastMoneyUnavailableError(`${hostKey} data:null (soft-limit or unknown)`, {
          code: 'EASTMONEY_EMPTY_DATA',
          host,
          status: resp.status,
        });
      }
      return { json, fetchedAt: new Date(now()).toISOString(), host };
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  const envelope = (meta, parsed) => ({
    ok: true,
    source: 'eastmoney',
    available: true,
    host: meta.host,
    fetchedAt: meta.fetchedAt,
    // 接口本身不回行情时点时 asOf=null：周末/盘后回包是最近收盘快照，
    // 调用方不得冒充实时。行内 time 字段（如 fflow）为数据自带时点。
    asOf: null,
    ...parsed, // parsed.asOf（data.dt）存在时覆盖上面的 null
  });

  async function clistPage({ fs = FS_ALL_A, fid = 'f3', pn = 1, pz = 100, po = 1, fields = CLIST_DEFAULT_FIELDS } = {}) {
    if (!Number.isInteger(pz) || pz < 1 || pz > 500) {
      throw new RangeError('pz must be 1..500 (self-imposed cap; server max unverified)');
    }
    if (!Number.isInteger(pn) || pn < 1) throw new RangeError('pn must be >=1');
    const meta = await requestJson('push2', '/api/qt/clist/get', {
      pn, pz, po, np: 1, fltt: 2, invt: 2, fid, fs, fields,
    });
    return envelope(meta, { ...parseClist(meta.json), pn, pz, fid, fs });
  }

  // 全市场批量分页：串行、空页即停（防 total 虚报死循环）、按 market+code 去重；
  // 中途失败抛不可用并带 partialCount，绝不把部分页冒充全市场。
  async function clistAll({ fs = FS_ALL_A, fid = 'f3', pz = 200, po = 1, fields, maxPages = 40 } = {}) {
    const seen = new Map();
    let total = null;
    let pagesFetched = 0;
    for (let pn = 1; pn <= maxPages; pn++) {
      let page;
      try {
        page = await clistPage({ fs, fid, pn, pz, po, fields });
      } catch (e) {
        if (e instanceof EastMoneyUnavailableError) e.partialCount = seen.size;
        throw e;
      }
      pagesFetched++;
      if (total === null) total = page.total;
      if (page.rows.length === 0) break;
      for (const r of page.rows) seen.set(`${r.market}:${r.code}`, r);
      if (total !== null && seen.size >= total) break;
      if (page.rows.length < pz) break;
    }
    const complete = total !== null && seen.size >= total;
    return {
      ok: complete,
      source: 'eastmoney',
      available: true,
      complete,
      total,
      pagesFetched,
      rows: [...seen.values()],
      note: complete ? null : 'pagination ended before total; do not treat as full market',
    };
  }

  // 涨速榜 f22（窗口未标定）/ 5分钟涨跌榜 f11 / 放量榜三口径分开：
  // 量比 f10、成交量 f5(手)、成交额 f6(元)。“放量”无唯一定义，禁止混用。
  const rank = (fid) => ({ pz = 50, po = 1, fs = FS_ALL_A } = {}) => clistPage({ fs, fid, pn: 1, pz, po });

  async function minuteFundFlow(secid) {
    const meta = await requestJson('push2', '/api/qt/stock/fflow/kline/get', {
      secid, klt: 1, lmt: 0, fields1: 'f1,f2,f3,f7', fields2: 'f51,f52,f53,f54,f55,f56',
    });
    return envelope(meta, parseFundFlow(meta.json));
  }

  async function dailyFundFlow(secid, { lmt = 30 } = {}) {
    const meta = await requestJson('push2his', '/api/qt/stock/fflow/daykline/get', {
      secid, klt: 101, lmt, fields1: 'f1,f2,f3,f7',
      fields2: 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65',
    });
    return envelope(meta, parseFundFlow(meta.json));
  }

  // ut 为东财公开页面固定参数（非凭据）；缺失时 push2ex 回 data:null（2026-12-19 实测）。
  const PUSH2EX_UT = '7eea3edcaed734bea9cbfc24409ed989';

  async function stockChanges({ types = [8201, 8202, 8203, 8204], pageindex = 0, pagesize = 100 } = {}) {
    if (pagesize > 500) throw new RangeError('pagesize must be <=500 (self-imposed cap)');
    const meta = await requestJson('push2ex', '/getAllStockChanges', {
      type: types.join(','), pageindex, pagesize, dpt: 'wzchanges', ut: PUSH2EX_UT,
    });
    return envelope(meta, parseStockChanges(meta.json));
  }

  // referenceRows 可选：同快照 clist 板块行（f62 元）。传入则做 zjl
  // 单位对账，冲突时剥离 mainNetYuan 并附 zjlReconciliation 证据；
  // 不传则按 2026-12-19 对账结论（万元×10000）出数。
  async function boardChanges({ pageindex = 0, pagesize = 100, referenceRows = null } = {}) {
    if (pagesize > 500) throw new RangeError('pagesize must be <=500 (self-imposed cap)');
    const meta = await requestJson('push2ex', '/getAllBKChanges', {
      dpt: 'wzchanges', ut: PUSH2EX_UT, pageindex, pagesize,
    });
    const parsed = parseBoardChanges(meta.json);
    if (!referenceRows) return envelope(meta, parsed);
    const zjlReconciliation = reconcileBoardZjlUnit(parsed.rows, referenceRows);
    return envelope(meta, {
      ...parsed,
      rows: applyBoardZjlReconciliation(parsed.rows, zjlReconciliation),
      zjlReconciliation,
    });
  }

  async function boardRank({ kind = 'industry', fid = 'f22', pz = 50, po = 1 } = {}) {
    const fs = FS_BOARD[kind];
    if (!fs) throw new RangeError(`unknown board kind: ${kind}`);
    return clistPage({ fs, fid, pn: 1, pz, po });
  }

  return {
    clistPage,
    clistAll,
    speedRank: rank('f22'),
    fiveMinRank: rank('f11'),
    volumeRatioRank: rank('f10'),
    volumeRank: rank('f5'),
    amountRank: rank('f6'),
    boardRank,
    minuteFundFlow,
    dailyFundFlow,
    stockChanges,
    boardChanges,
  };
}
