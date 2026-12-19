// batch71 线1/10：P1-B classify10 逐项严格校验（独立新模块，未接共享派发）
// 编号：04.a 04.b FN110 MD11 MD17 MD18 MD27 SYS03 SYS04 SYS13
// 背景：329 台账把 10 条都挂 takeover-01/classifyState（MD26 八态），但
// dispatchBinding 实际走 muse-wiring-semantics 的 STUDY/CUSTOM/action 逐项规格，
// classifyState 本体从不被这 10 条调用。本模块不改共享文件，供主工程审查后
// 决定是否把下列收紧口径并入 semantics；在此之前不计完成、不计签收。
// 口径：入参均为自报证据，最高 partial、ok 恒 false、acceptance 恒
// not-formally-accepted；纯复算通过也不冒充 executed（真源/后端未验）。
import { semanticsEntryGate } from './muse-wiring-envelope.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';

export const CLASSIFY10_IDS = Object.freeze(
  ['04.a', '04.b', 'FN110', 'MD11', 'MD17', 'MD18', 'MD27', 'SYS03', 'SYS04', 'SYS13']);

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
// 日期归一：YYYY-MM-DD 或 YYYYMMDD -> YYYY-MM-DD，非法/不存在日期返回 null
function normDay(v) {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
// epoch ms -> 北京时间日期（A 股交易日口径，避免 UTC 跨日误杀）
const cstDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);

const out = (id, state, reason, computed = null) => ({
  ok: false, state, level: 'partial', id, reason,
  computed: stripSensitive(computed), acceptance: 'not-formally-accepted',
});
const missing = (id, fields) => out(id, 'missing', `必需入参缺失：${fields.join('、')}`, { missingFields: fields });
const rejected = (id, reason, computed = null) => out(id, 'rejected', reason, computed);
const partial = (id, reason, computed) => out(id, 'partial', reason, computed);

// 研究样本公共门（04.a/04.b）：分母/分子/来源/首次可知≤决策≤现在，率复算
function studyBase(id, p, now) {
  const s = p.sample ?? p.evidence;
  if (!isObj(s)) return { err: missing(id, ['sample{denominator,numerator,source,firstKnownAt,decisionAt}']) };
  const need = ['denominator', 'numerator', 'source', 'firstKnownAt', 'decisionAt'];
  const miss = need.filter(k => s[k] === undefined || s[k] === null || s[k] === '');
  if (miss.length) return { err: missing(id, miss.map(k => `sample.${k}`)) };
  if (!Number.isSafeInteger(s.denominator) || s.denominator <= 0) return { err: rejected(id, '分母须为正整数') };
  if (!Number.isSafeInteger(s.numerator) || s.numerator < 0 || s.numerator > s.denominator)
    return { err: rejected(id, '分子须在 0–分母之间') };
  if (!fin(s.firstKnownAt) || !fin(s.decisionAt)) return { err: rejected(id, '首次可知/决策时点须为 epoch ms') };
  if (s.firstKnownAt > s.decisionAt) return { err: rejected(id, '首次可知晚于决策时点：未来函数') };
  if (s.decisionAt > now) return { err: rejected(id, '决策时点在未来：未来函数') };
  if (!nonEmpty(s.source) || /无证据|没有来源|无来源|unknown|none/i.test(s.source))
    return { err: rejected(id, '样本来源须为明确字符串') };
  const ratePct = s.numerator / s.denominator * 100;
  if (fin(s.claimedRatePct) && Math.abs(s.claimedRatePct - ratePct) > 0.11)
    return { err: rejected(id, `声称率 ${s.claimedRatePct}% 与复核 ${ratePct.toFixed(2)}% 不符`, { ratePct }) };
  return { s, ratePct };
}

const CHECKS = {
  // 04.a 历史全市场重演：按历史交易日真实名册扫描全市场
  '04.a'(p, now) {
    const { err, s, ratePct } = studyBase('04.a', p, now);
    if (err) return err;
    const tradeDay = normDay(s.tradeDay);
    if (!tradeDay) return rejected('04.a', 'sample.tradeDay 须为合法日期');
    if (tradeDay > cstDay(s.decisionAt)) return rejected('04.a', '历史交易日晚于决策日：未来名册');
    if (!Number.isSafeInteger(s.rosterCount) || s.rosterCount <= 0)
      return rejected('04.a', 'sample.rosterCount 须为正整数');
    // 全市场扫描：分母必须就是当日名册数，子集样本不得冒充全市场覆盖率
    if (s.denominator !== s.rosterCount)
      return rejected('04.a', `分母 ${s.denominator}≠当日名册 ${s.rosterCount}，非全市场扫描`,
        { rosterCoveragePct: s.numerator / s.rosterCount * 100 });
    if (s.scannedCodes !== undefined) {
      if (!Array.isArray(s.scannedCodes) || !s.scannedCodes.every(code6) ||
          new Set(s.scannedCodes).size !== s.scannedCodes.length)
        return rejected('04.a', 'scannedCodes 须为无重复六位代码数组');
      if (s.scannedCodes.length !== s.numerator)
        return rejected('04.a', `scannedCodes ${s.scannedCodes.length} 支≠分子 ${s.numerator}`);
    }
    return partial('04.a', '名册覆盖率复算通过；历史名册真源与重演本身未验',
      { tradeDay, rosterCount: s.rosterCount, scanned: s.numerator, ratePct });
  },
  // 04.b 历史重演覆盖当时股票/新股/退市/停牌/特殊状态
  '04.b'(p, now) {
    const { err, s, ratePct } = studyBase('04.b', p, now);
    if (err) return err;
    if (!Array.isArray(s.categories)) return missing('04.b', ['sample.categories[]']);
    const ALIAS = { regular: 'regular', '当时股票': 'regular', normal: 'regular',
      'new-listed': 'new-listed', new: 'new-listed', '新股': 'new-listed',
      delisted: 'delisted', '退市': 'delisted', '退市股': 'delisted',
      suspended: 'suspended', '停牌': 'suspended', '停牌股': 'suspended',
      special: 'special', st: 'special', '特殊状态': 'special', 'ST': 'special' };
    const kinds = [];
    for (const c of s.categories) {
      const raw = isObj(c) ? c.kind : c;
      const kind = typeof raw === 'string' ? ALIAS[raw.trim()] : undefined;
      if (!kind) return rejected('04.b', `未知特殊状态类别：${String(raw)}`);
      if (isObj(c) && c.count !== undefined &&
          (!Number.isSafeInteger(c.count) || c.count <= 0 || c.count > s.denominator))
        return rejected('04.b', `类别 ${kind} count 须为 1–分母的正整数`);
      kinds.push(kind);
    }
    if (new Set(kinds).size !== kinds.length) return rejected('04.b', 'categories 类别重复');
    const required = ['regular', 'new-listed', 'delisted', 'suspended', 'special'];
    const absent = required.filter(k => !kinds.includes(k));
    if (absent.length) return rejected('04.b', `特殊状态覆盖缺类：${absent.join('、')}`, { kinds });
    return partial('04.b', '五类状态齐备且率复算通过；各类真实样本真源未验',
      { categories: kinds, ratePct });
  },
  // FN110 historyRefresh 刷新历史 POST：只验计划/回读一致，永不 executed
  FN110(p, now) {
    if (p.action === undefined) return missing('FN110', ['action（须为 historyRefresh）']);
    if (p.action !== 'historyRefresh') return rejected('FN110', `动作串项：入参 ${p.action}`);
    if (p.method !== undefined && (typeof p.method !== 'string' || p.method.trim().toUpperCase() !== 'POST'))
      return rejected('FN110', '方法串项：须 POST');
    if (p.route !== undefined && p.route !== '/api/research/history-refresh')
      return rejected('FN110', `路由串项：入参 ${p.route}`);
    if (p.role !== 'edit') return rejected('FN110', `写动作须 edit 角色，实际 ${p.role ?? '未标'}`);
    const from = normDay(p.from), to = normDay(p.to);
    if (!from || !to || from > to) return rejected('FN110', '须 from≤to 合法日期');
    if (to > cstDay(now)) return rejected('FN110', '刷新区间含未来日期，历史数据不存在');
    let readbackVerified = false;
    if (p.readback !== undefined) {
      const r = p.readback;
      // 回读必须回显本动作的区间（无关 code 等字段不算回读，防冒充 executed）
      if (!isObj(r) || normDay(r.from) !== from || normDay(r.to) !== to)
        return rejected('FN110', '回读未回显 from/to 区间，不构成 historyRefresh 回读');
      const n = r.refreshedCount ?? r.rows;
      if (!Number.isSafeInteger(n) || n < 0) return rejected('FN110', '回读须 refreshedCount/rows 非负整数');
      readbackVerified = true;
    }
    return partial('FN110', readbackVerified
      ? '区间与回读一致；后端真实刷新结果未验，不冒充 executed'
      : '刷新计划参数域通过；未真实执行/未回读',
      { from, to, readbackVerified });
  },
  // MD11 同证券时点口径快照跨模块/设备共享：同码/同日/同时点/同价/多消费者
  MD11(p) {
    if (!Array.isArray(p.snapshots) || p.snapshots.length < 2) return missing('MD11', ['snapshots[≥2]']);
    const norm = [];
    for (const x of p.snapshots) {
      if (!isObj(x) || !code6(x.code)) return rejected('MD11', '快照须 code 六位');
      const day = normDay(x.day);
      if (!day) return rejected('MD11', '快照 day 须为合法日期');
      if (!fin(x.quoteAt) || x.quoteAt <= 0) return rejected('MD11', '快照 quoteAt 须为正数 epoch ms（缺失/字符串不共享）');
      if (!fin(x.price) || x.price <= 0) return rejected('MD11', '快照 price 须为正数');
      const consumer = x.consumer ?? x.module ?? x.device;
      if (!nonEmpty(consumer)) return rejected('MD11', '快照须标 consumer/module/device 证明跨模块共享');
      norm.push({ code: x.code, day, quoteAt: x.quoteAt, price: x.price,
        consumer: consumer.trim(), hash: x.hash ?? x.fingerprint ?? null });
    }
    const key = x => `${x.code}|${x.day}|${x.quoteAt}`;
    if (new Set(norm.map(key)).size !== 1)
      return rejected('MD11', '跨模块/设备快照口径不一致（代码/日/时点）');
    if (norm.some(x => Math.abs(x.price - norm[0].price) > 1e-9))
      return rejected('MD11', '同口径快照价格不一致，疑似串股/旧价混入',
        { prices: norm.map(x => x.price) });
    const hashes = norm.map(x => x.hash).filter(h => h !== null);
    if (hashes.length && (hashes.length !== norm.length || new Set(hashes.map(String)).size !== 1))
      return rejected('MD11', '快照指纹缺失或不一致');
    const consumers = [...new Set(norm.map(x => x.consumer))];
    if (consumers.length < 2) return rejected('MD11', '消费者不足两个，未证跨模块/设备共享');
    return partial('MD11', '同口径同价快照多消费者一致；快照真源时效未验',
      { shared: key(norm[0]), price: norm[0].price, consumers });
  },
  // MD17 核官方文档/开源取数/合规免费备选小样本
  MD17(p, now) {
    if (!Array.isArray(p.sources) || !p.sources.length) return missing('MD17', ['sources[]']);
    const ids = new Set();
    for (const x of p.sources) {
      if (!isObj(x) || !nonEmpty(x.id)) return rejected('MD17', '逐源须 id 非空');
      if (ids.has(x.id.trim())) return rejected('MD17', `源 id 重复：${x.id}`);
      ids.add(x.id.trim());
      let url;
      try { url = new URL(x.docUrl); } catch { return rejected('MD17', `源 ${x.id} docUrl 非合法 URL`); }
      if (url.protocol !== 'https:') return rejected('MD17', `源 ${x.id} docUrl 须 https 官方文档`);
      if (x.license !== 'explicit' || x.cost !== 'free')
        return rejected('MD17', `源 ${x.id} 授权/费用未核清（须 explicit+free）`);
      if (!Number.isSafeInteger(x.sampleSize) || x.sampleSize <= 0)
        return rejected('MD17', `源 ${x.id} 小样本 sampleSize 须正整数`);
      const checkedAt = normDay(x.checkedAt);
      if (!checkedAt) return missing('MD17', [`sources[${x.id}].checkedAt`]);
      if (checkedAt > cstDay(now)) return rejected('MD17', `源 ${x.id} 核查日在未来`);
      if (x.kind !== undefined && !['official', 'open-source', 'free-alternative'].includes(x.kind))
        return rejected('MD17', `源 ${x.id} kind 须 official/open-source/free-alternative`);
    }
    return partial('MD17', '逐源文档/授权/小样本证据结构通过；文档内容与样本真伪未验',
      { sources: [...ids] });
  },
  // MD18 全市场历史日线补齐及交易日连续性
  MD18(p) {
    if (!Array.isArray(p.tradingDays) || !p.tradingDays.length || !Array.isArray(p.barDays))
      return missing('MD18', ['tradingDays[]', 'barDays[]']);
    if (p.code !== undefined && !code6(p.code)) return rejected('MD18', 'code 须六位');
    const td = p.tradingDays.map(normDay), bd = p.barDays.map(normDay);
    if (td.includes(null) || bd.includes(null)) return rejected('MD18', '日期参数域异常');
    if (new Set(td).size !== td.length) return rejected('MD18', 'tradingDays 重复，分母虚增');
    if (new Set(bd).size !== bd.length) return rejected('MD18', 'barDays 重复，疑似重复补齐');
    const tdSet = new Set(td), bdSet = new Set(bd);
    const extra = bd.filter(d => !tdSet.has(d));
    if (extra.length) return rejected('MD18', `非交易日 bar 混入：${extra.join('、')}`, { extra });
    const gaps = td.filter(d => !bdSet.has(d));
    const continuityPct = (1 - gaps.length / td.length) * 100;
    if (fin(p.claimedContinuityPct) && Math.abs(p.claimedContinuityPct - continuityPct) > 0.11)
      return rejected('MD18', `声称连续率 ${p.claimedContinuityPct}%≠复核 ${continuityPct.toFixed(2)}%`,
        { gaps, continuityPct });
    return partial('MD18', gaps.length ? '连续性已复算，存在缺口待补齐' : '连续性复算无缺口；日线真源未验',
      { tradingDays: td.length, gaps, continuityPct });
  },
  // MD27 逐指标依赖/接口/计算/异常影响反查：唯一 id、无自环、无环、无悬空
  MD27(p) {
    if (!Array.isArray(p.indicators) || !p.indicators.length) return missing('MD27', ['indicators[]']);
    const byId = new Map();
    for (const x of p.indicators) {
      if (!isObj(x) || !nonEmpty(x.id)) return rejected('MD27', '指标须 id 非空字符串');
      const id = x.id.trim();
      if (byId.has(id)) return rejected('MD27', `指标 id 重复：${id}`);
      if (!Array.isArray(x.deps) || !x.deps.every(nonEmpty))
        return rejected('MD27', `指标 ${id} deps 须非空字符串数组`);
      const deps = x.deps.map(d => d.trim());
      if (new Set(deps).size !== deps.length) return rejected('MD27', `指标 ${id} deps 重复`);
      if (deps.includes(id)) return rejected('MD27', `指标 ${id} 自依赖`);
      if (!nonEmpty(x.interface) || !nonEmpty(x.calc) || !nonEmpty(x.impact))
        return rejected('MD27', `指标 ${id} 接口/计算/异常影响须非空字符串`);
      byId.set(id, deps);
    }
    const dangling = [...byId.values()].flat()
      .filter(d => !byId.has(d) && !/^ext:\S+$/.test(d));
    if (dangling.length) return rejected('MD27', `依赖悬空：${[...new Set(dangling)].join('、')}`);
    // 环路检测（迭代 DFS 三色标记）
    const color = new Map([...byId.keys()].map(k => [k, 0]));
    for (const start of byId.keys()) {
      if (color.get(start)) continue;
      const stack = [[start, 0]];
      while (stack.length) {
        const [node, idx] = stack[stack.length - 1];
        if (idx === 0) color.set(node, 1);
        const deps = (byId.get(node) || []).filter(d => byId.has(d));
        if (idx < deps.length) {
          stack[stack.length - 1][1]++;
          const next = deps[idx];
          if (color.get(next) === 1) return rejected('MD27', `依赖环路：${node}→${next}`);
          if (!color.get(next)) stack.push([next, 0]);
        } else { color.set(node, 2); stack.pop(); }
      }
    }
    return partial('MD27', '依赖图唯一/无环/无悬空；接口与计算实现真伪未验',
      { indicators: byId.size });
  },
  // SYS03 市场证券标识与同名消歧，板块行业历史归属
  SYS03(p) {
    if (!Array.isArray(p.securities) || !p.securities.length) return missing('SYS03', ['securities[]']);
    const MARKET = { SH: 'SH', SSE: 'SH', SZ: 'SZ', SZSE: 'SZ', BJ: 'BJ', BSE: 'BJ' };
    const seen = new Map();
    for (const x of p.securities) {
      if (!isObj(x) || !code6(x.code) || !nonEmpty(x.name))
        return rejected('SYS03', '证券标识须 code 六位+name 非空');
      const market = typeof x.market === 'string' ? MARKET[x.market.trim().toUpperCase()] : undefined;
      if (!market) return rejected('SYS03', `市场标识非法：${String(x.market)}（须 SH/SZ/BJ）`);
      if (!nonEmpty(x.board) || !nonEmpty(x.industry))
        return rejected('SYS03', `证券 ${x.code} 板块/行业历史归属缺失`);
      const from = normDay(x.validFrom);
      if (!from) return rejected('SYS03', `证券 ${x.code} 归属 validFrom 须合法日期`);
      if (x.validTo != null && (!normDay(x.validTo) || normDay(x.validTo) < from))
        return rejected('SYS03', `证券 ${x.code} 归属 validTo 早于 validFrom`);
      const k = `${market}|${x.code}`;
      const prev = seen.get(k);
      if (prev && prev !== x.name.trim()) return rejected('SYS03', `同市场同代码异名：${k}`);
      if (prev) return rejected('SYS03', `证券标识重复：${k}`);
      seen.set(k, x.name.trim());
    }
    return partial('SYS03', '标识唯一且板块行业归属齐备；归属历史真源未验',
      { securities: seen.size });
  },
  // SYS04 上市/ST/停复牌/退市及历史名册有效期
  SYS04(p) {
    const day = normDay(p.day);
    if (!Array.isArray(p.roster) || !p.roster.length || !day) return missing('SYS04', ['roster[]', 'day']);
    const byCode = new Map();
    for (const x of p.roster) {
      if (!isObj(x) || !code6(x.code)) return rejected('SYS04', '名册 code 须六位');
      const from = normDay(x.validFrom);
      const to = x.validTo == null ? null : normDay(x.validTo);
      if (!from || (x.validTo != null && (!to || to < from)))
        return rejected('SYS04', `名册 ${x.code} 有效期异常`);
      if (!['listed', 'ST', 'suspended', 'delisted'].includes(x.status))
        return rejected('SYS04', `名册 ${x.code} 状态非法：${String(x.status)}`);
      if (x.status === 'delisted' && !to)
        return rejected('SYS04', `退市股 ${x.code} 须标 validTo（退市日）`);
      const periods = byCode.get(x.code) || [];
      for (const q of periods)
        if (from <= (q.to || '9999-12-31') && q.from <= (to || '9999-12-31'))
          return rejected('SYS04', `名册 ${x.code} 有效期重叠（同股双状态）`);
      periods.push({ from, to, status: x.status });
      byCode.set(x.code, periods);
    }
    let activeOnDay = 0, delistedOnDay = 0;
    for (const periods of byCode.values()) for (const q of periods) {
      if (q.from <= day && (!q.to || day <= q.to)) {
        if (q.status === 'delisted') delistedOnDay++; else activeOnDay++;
      }
    }
    if (fin(p.claimedActiveCount) && p.claimedActiveCount !== activeOnDay)
      return rejected('SYS04', `声称当日有效 ${p.claimedActiveCount}≠复核 ${activeOnDay}`,
        { activeOnDay, delistedOnDay });
    if (activeOnDay === 0)
      return rejected('SYS04', '当日无有效名册（全过期/全退市），不得报通过',
        { activeOnDay, delistedOnDay });
    return partial('SYS04', '名册有效期与当日有效数复算通过；历史名册真源未验',
      { roster: byCode.size, day, activeOnDay, delistedOnDay });
  },
  // SYS13 行情/接口/指标/策略异常检测与隔离
  SYS13(p, now) {
    if (!Array.isArray(p.anomalies) || !p.anomalies.length) return missing('SYS13', ['anomalies[]']);
    const ids = new Set(), kinds = new Set();
    for (const x of p.anomalies) {
      if (!isObj(x) || !['quote', 'interface', 'indicator', 'strategy'].includes(x.kind))
        return rejected('SYS13', '异常 kind 须 quote/interface/indicator/strategy');
      if (x.isolated !== true) return rejected('SYS13', `${x.kind} 异常未隔离`);
      if (!nonEmpty(x.reason)) return rejected('SYS13', `${x.kind} 异常 reason 须非空`);
      if (!nonEmpty(x.source)) return rejected('SYS13', `${x.kind} 异常须标 source`);
      if (!fin(x.detectedAt) || x.detectedAt <= 0) return rejected('SYS13', `${x.kind} 异常 detectedAt 须 epoch ms`);
      if (x.detectedAt > now) return rejected('SYS13', `${x.kind} 异常检测时点在未来`);
      if (x.kind !== 'interface' && !code6(x.code))
        return rejected('SYS13', `${x.kind} 异常须绑定 code 六位`);
      if (x.severity !== undefined && !['low', 'medium', 'high', 'critical'].includes(x.severity))
        return rejected('SYS13', `异常 severity 非法：${String(x.severity)}`);
      if (x.id !== undefined) {
        if (!nonEmpty(x.id) || ids.has(x.id.trim())) return rejected('SYS13', '异常 id 缺失/重复');
        ids.add(x.id.trim());
      }
      kinds.add(x.kind);
    }
    const all = ['quote', 'interface', 'indicator', 'strategy'];
    return partial('SYS13', '异常逐条已隔离且绑定来源/时点；检测覆盖完整性未验',
      { anomalies: p.anomalies.length, kindsPresent: [...kinds],
        kindsAbsent: all.filter(k => !kinds.has(k)) });
  },
};

export function auditClassify10(id, payload, opts = {}) {
  if (!CLASSIFY10_IDS.includes(id))
    return { ok: false, state: 'unbound', id, reason: '不在 classify10 范围',
      acceptance: 'not-formally-accepted' };
  if (!isObj(payload)) return missing(id, ['payload 对象']);
  if (payload.itemId !== undefined && payload.itemId !== id)
    return rejected(id, `编号串项：本条 ${id}，入参 ${payload.itemId}`);
  const rej = payloadRejection(payload);
  if (rej) return rejected(id, `判定真源拒绝：${rej}`);
  const gate = semanticsEntryGate(id, payload);
  if (!gate.ok) return rejected(id, `入口gate拒绝：${gate.reason}`);
  const now = fin(opts.now) ? opts.now : Date.now();
  try { return CHECKS[id](payload, now); }
  catch (e) { return rejected(id, `校验异常：${String(e?.message || e)}`); }
}
