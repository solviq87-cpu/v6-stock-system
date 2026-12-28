// C329 模块05(10条)+08(9条)+10(5条) 逐项真实业务语义。
// 模式同 muse-wiring-semantics.mjs：每条独立参数域 + 计算/状态复核 + 串项拒绝；
// 缺必需入参=missing，违反参数域/复核不符/串项=rejected；
// full=纯判定可由入参完全决定（通过=executed），partial=结构/权限/证据/复核可判
// 但后端执行/实发/真机未验（通过=partial，不冒充完成/正式验收）。
// check(spec,p,helpers)：helpers 可选，签名同 semantics 内部
//   missing(spec,fields) / rejected(spec,reason,computed,checks) /
//   passed(spec,computed,checks) / result(spec,state,reason,computed,checks)；
// 未提供时用本文件等价实现。返回值统一 {ok,state,level,kind,reason,computed,checks,acceptance}。
import * as T2 from './takeover-02.mjs';
import * as T3 from './takeover-03.mjs';
import * as T4 from './takeover-04.mjs';
import * as T6 from './takeover-06.mjs';
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { isSensitiveKey, stripSensitive } from './muse-wiring-sensitive.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const near = (a, b, tol) => fin(a) && fin(b) && Math.abs(a - b) <= tol;
const nonEmptyStr = v => typeof v === 'string' && v.length > 0;

// ---- 结果构造（helpers 适配 + 归一化，状态口径不被 helpers 默认值带偏）----
function makeCtx(spec, helpers) {
  const h = isObj(helpers) ? helpers : {};
  const norm = (r, state, reason, computed, checks) => {
    const base = isObj(r) ? r : {};
    return {
      ...base, ok: state === 'executed', state,
      level: spec.level, kind: spec.kind, id: spec.id, module: spec.module,
      reason: base.reason ?? reason,
      computed: stripSensitive(base.computed ?? computed ?? null),
      checks: base.checks ?? checks ?? [],
      acceptance: 'not-formally-accepted',
    };
  };
  const call = (fn, args) => { try { return typeof fn === 'function' ? fn(...args) : null; } catch { return null; } };
  return {
    missing: fields => norm(call(h.missing, [spec, fields]), 'missing',
      `必需入参缺失：${fields.join('、')}`, { missingFields: fields }),
    rejected: (reason, computed = null, checks = []) =>
      norm(call(h.rejected, [spec, reason, computed, checks]), 'rejected', reason, computed, checks),
    pass: (computed, checks = [], reason = '语义校验通过') => {
      const state = spec.level === 'full' ? 'executed' : 'partial';
      const r = call(h.result, [spec, state, reason, computed, checks]) ??
        call(h.passed, [spec, computed, checks]);
      return norm(r, state, reason, computed, checks);
    },
    // 纯判定已执行但结论为拦截/不可用时仍是 executed（判定跑完），仅 full 条可用。
    executed: (computed, reason, checks = []) =>
      norm(call(h.result, [spec, 'executed', reason, computed, checks]), 'executed', reason, computed, checks),
  };
}

// 必需字段缺失（undefined/null/''）-> missing；类型/取值错误由各条判 rejected。
const missFields = (p, fields) => fields.filter(k => p[k] === undefined || p[k] === null || p[k] === '');

// 路由权限条（RT）：期望字母 E/T 仅 edit；前端守卫矩阵实测，写路由未入白名单=partial 不冒充后端已验。
function routeCheck(H, p, route, pairs) {
  // batch70 三份 routeCheck 收敛：route 串项、method 非字符串拒绝且 trim
  // 后大写、身份矛盾拒绝、矩阵核对至多 partial 标注仅矩阵审计。
  if (p.route !== undefined && p.route !== route)
    return H.rejected(`路由串项：本条 ${route}，入参 ${p.route}`);
  if (p.method !== undefined && typeof p.method !== 'string')
    return H.rejected('method 须为字符串（非字符串不强转）');
  if (p.sessionRole !== undefined && p.role !== undefined &&
      normalizeRole(p.sessionRole) !== normalizeRole(p.role))
    return H.rejected(`身份矛盾：会话角色 ${p.sessionRole} 与自报 role ${p.role} 不符`);
  if (Object.is(p.authenticated, false) && p.role !== undefined)
    return H.rejected('身份矛盾：authenticated=false 却自报 role');
  if (p.role === undefined && p.audit !== true)
    return H.missing(['role（或 audit=true 做权限矩阵审计）']);
  const matrix = pairs.map(({ method, letter }) => ({
    method, letter, route,
    view: permissionFor('view', method, route).allow,
    edit: permissionFor('edit', method, route).allow,
    unknown: permissionFor('unknown', method, route).allow,
  }));
  if (matrix.some(m => (m.letter === 'E' || m.letter === 'T') && m.view))
    return H.rejected(`查看角色越权可达编辑路由：${route}`, { matrix });
  if (matrix.some(m => m.unknown)) return H.rejected('未知角色可达：默认拒绝失效', { matrix });
  if (p.role !== undefined || p.method !== undefined) {
    const method = (p.method === undefined ? pairs[0].method : p.method.trim().toUpperCase());
    const pair = pairs.find(x => x.method === method);
    if (!pair) return H.rejected(`方法串项：${method} 不在该条 ${pairs.map(x => x.method).join('/')}`, { matrix });
    const role = normalizeRole(p.role);
    const expectAllow = ['V', 'M', 'A'].includes(pair.letter) ? role !== 'unknown' : role === 'edit';
    if (!expectAllow)
      return H.rejected(`角色 ${p.role ?? '未标'} 无权 ${method} ${route}（期望 ${pair.letter}）`, { matrix });
  }
  const blocked = matrix.filter(m => m.letter !== 'A' && !m.edit);
  const stricter = matrix.filter(m => (m.letter === 'V' || m.letter === 'M') && !m.view);
  return H.pass({ route, matrix, frontendBlocked: blocked.map(m => m.method) },
    [{ name: 'permission-matrix', ok: true }],
    blocked.length ? '仅矩阵审计：期望权限与前端守卫已核（view/unknown 拒绝）；该路由未入前端白名单（预览禁写/未接线），后端权限未验'
      : stricter.length ? '仅矩阵审计：前端守卫严于期望字母（查看角色不可达），后端权限未验'
      : '仅矩阵审计：期望权限与前端守卫一致；无真实请求/回包，后端权限未验');
}

// FLOW 全链标识：阶段集合必须恰为本条两阶段（喂兄弟 FLOW 载荷=串项拒绝），
// 同 sampleId/同 code、时序不倒置、后段引用前段 id。
function chainCheck(H, p, [a, b], refKey) {
  const miss = missFields(p, ['sampleId', 'code', 'chain']);
  if (miss.length) return H.missing(miss);
  if (!code6(p.code)) return H.rejected('code 须六位数字');
  if (!Array.isArray(p.chain) || !p.chain.length) return H.rejected('chain 须非空数组');
  const stages = p.chain.map(x => x?.stage);
  if (JSON.stringify([...stages].sort()) !== JSON.stringify([a, b].sort()))
    return H.rejected(`阶段串项：本条为 ${a}→${b}，入参 ${stages.join('→') || '无'}`);
  const A = p.chain.find(x => x.stage === a), B = p.chain.find(x => x.stage === b);
  for (const [name, x] of [[a, A], [b, B]]) {
    if (x.sampleId !== p.sampleId) return H.rejected(`${name} 阶段 sampleId 与全链不一致（串样本）`);
    if (x.code !== p.code) return H.rejected(`${name} 阶段 code 与全链不一致（串股）`);
    if (!fin(x.at)) return H.rejected(`${name} 阶段缺时点 at（epoch ms）`);
  }
  if (B.at < A.at) return H.rejected(`${b} 时点早于 ${a}：全链时序倒置`);
  if (refKey) {
    if (!A.id) return H.rejected(`${a} 阶段缺 id，后段无从引用`);
    if (B[refKey] !== A.id) return H.rejected(`${b}.${refKey} 未引用 ${a}.id（断链）`);
  }
  if (A.strategyVersion !== undefined && B.strategyVersion !== undefined &&
      A.strategyVersion !== B.strategyVersion)
    return H.rejected('两阶段策略版本不一致');
  return H.pass({ sampleId: p.sampleId, code: p.code, stages: [a, b], spanMs: B.at - A.at },
    [{ name: 'chain-identity', ok: true }, { name: 'chain-order', ok: true }],
    '全链标识/时序/引用复核通过；真实样本后端真伪未验');
}

// Only inspect redacted evidence. This does not grant dispatch authority or
// substitute for the server's check against the persisted owner binding.
const channelRef = v => typeof v === 'string' && /^[a-zA-Z0-9._-]{1,96}$/.test(v);
const unsafeChannelData = (value, depth = 0) => {
  if (!value || typeof value !== 'object') return false;
  if (depth > 8) return true;
  return Object.entries(value).some(([key, item]) =>
    (key !== 'sessionRole' && isSensitiveKey(key)) || unsafeChannelData(item, depth + 1));
};
export const changesRoute = p => p.fallbackChannelId !== undefined || p.fallback !== undefined ||
  p.publicChannel !== undefined || p.publicWebhook !== undefined || p.channels !== undefined ||
  ['autoRetry','autoResend','autoSwitchChannel'].some(k => p[k] !== undefined && p[k] !== false) ||
  (p.onFailure !== undefined && p.onFailure !== 'stop') ||
  (p.onTimeout !== undefined && p.onTimeout !== 'stop');

// ---- 逐条校验器 ----
const CHECKS = {
  // ================= 模块05 =================
  RT072: (H, p) => routeCheck(H, p, '/api/research/evidence-workbench',
    [{ method: 'GET', letter: 'E' }, { method: 'POST', letter: 'E' }]),

  RT077: (H, p) => {
    if (p.route !== undefined && p.route !== '/api/research/observe-stock')
      return H.rejected(`路由串项：本条 /api/research/observe-stock，入参 ${p.route}`);
    if (p.method !== undefined && String(p.method).toUpperCase() !== 'POST')
      return H.rejected(`方法串项：本条仅 POST，入参 ${p.method}`);
    if (p.action !== undefined && !['observe', 'observe-stock'].includes(p.action))
      return H.rejected(`动作串项：本条 observe-stock，入参 ${p.action}`);
    const miss = missFields(p, ['role', 'code', 'source', 'observedAt']);
    if (miss.length) return H.missing(miss);
    if (normalizeRole(p.role) !== 'edit') return H.rejected(`写观察须 edit 角色，实际 ${p.role}（期望 E）`);
    if (!code6(p.code)) return H.rejected('code 须六位数字');
    if (!nonEmptyStr(p.source)) return H.rejected('source 须标明观察来源');
    if (!fin(p.observedAt)) return H.rejected('observedAt 须为 epoch ms');
    if (fin(p.now) && p.observedAt > p.now) return H.rejected('observedAt 晚于 now：未来观察');
    if (p.sampleId !== undefined && p.detailSampleId !== undefined && p.sampleId !== p.detailSampleId)
      return H.rejected('观察 sampleId 与详情样本不一致（串样本）');
    return H.pass({ route: '/api/research/observe-stock', code: p.code, source: p.source,
      frontendWhitelisted: permissionFor('edit', 'POST', '/api/research/observe-stock').allow },
      [{ name: 'observe-domain', ok: true }], '观察入参域校验通过；未真实写入/回读，后端权限未验');
  },

  MD19: (H, p) => {
    // 除权除息参考价=(前收-现金分红+配股价×配股比例)/(1+送转比例+配股比例)，复权基准须与之同口径。
    const miss = missFields(p, ['code', 'day', 'prevClose', 'cashDividendPerShare',
      'splitRatio', 'rightsRatio', 'claimedExRightsPrice', 'basis']);
    if (miss.length) return H.missing(miss);
    if (!code6(p.code) || !dayOk(p.day)) return H.rejected('code/day 参数域异常');
    if (!['qfq', 'hfq', 'none'].includes(p.basis)) return H.rejected(`复权基准串项：${p.basis}（qfq/hfq/none）`);
    if (!fin(p.prevClose) || p.prevClose <= 0) return H.rejected('prevClose 须正数');
    for (const k of ['cashDividendPerShare', 'splitRatio', 'rightsRatio'])
      if (!fin(p[k]) || p[k] < 0) return H.rejected(`${k} 须非负数（无公司行动须显式填 0）`);
    if (p.rightsRatio > 0 && (!fin(p.rightsPrice) || p.rightsPrice <= 0))
      return H.missing(['rightsPrice（有配股须给配股价）']);
    if (p.cashDividendPerShare >= p.prevClose) return H.rejected('现金分红不小于前收：除息价非正');
    const exRights = (p.prevClose - p.cashDividendPerShare +
      (p.rightsRatio > 0 ? p.rightsPrice * p.rightsRatio : 0)) / (1 + p.splitRatio + p.rightsRatio);
    if (!near(p.claimedExRightsPrice, exRights, 0.011))
      return H.rejected(`声称除权参考价 ${p.claimedExRightsPrice}≠复核 ${exRights.toFixed(4)}`,
        { exRightsPrice: exRights });
    const hasAction = p.cashDividendPerShare > 0 || p.splitRatio > 0 || p.rightsRatio > 0;
    if (hasAction && p.basis === 'none' && near(p.claimedExRightsPrice, p.prevClose, 0.011))
      return H.rejected('有除权除息却以未复权前收为基准');
    if (fin(p.adjFactor)) {
      if (p.adjFactor <= 0) return H.rejected('adjFactor 须正数');
      if (p.basis === 'qfq' && !near(p.prevClose * p.adjFactor, exRights, 0.011))
        return H.rejected('前复权因子与除权参考价口径不一致', { exRightsPrice: exRights });
    }
    return H.pass({ code: p.code, day: p.day, exRightsPrice: exRights, basis: p.basis, hasAction },
      [{ name: 'ex-rights-recompute', ok: true }]);
  },

  MD20: (H, p) => {
    if (!Array.isArray(p.rows)) return H.missing(['rows[{source,code,day,prevClose,price,high,low,claimedChange,claimedChangePct,claimedAmplitudePct}]']);
    if (p.rows.length < 2) return H.missing(['rows 至少两行（旧缓存 + 新源）']);
    const sources = p.rows.map(r => r?.source);
    if (!sources.includes('cache') || sources.every(s => s === 'cache'))
      return H.rejected('须同时含旧缓存(cache)与新源行，单源不构成同口径对照');
    const codes = new Set(p.rows.map(r => r?.code)), days = new Set(p.rows.map(r => r?.day));
    if (codes.size !== 1 || !code6([...codes][0])) return H.rejected('跨股对照（code 不一致）');
    if (days.size !== 1 || !dayOk([...days][0])) return H.rejected('跨日对照（day 不一致）');
    const prevs = p.rows.map(r => r?.prevClose);
    if (prevs.some(v => !fin(v) || v <= 0)) return H.rejected('prevClose 须正数');
    if (Math.max(...prevs) - Math.min(...prevs) > 0.005)
      return H.rejected(`各源前收口径不一致：${prevs.join('/')}`, { prevCloses: prevs });
    const prev = prevs[0], computed = [];
    for (const r of p.rows) {
      if (![r.price, r.high, r.low].every(v => fin(v) && v > 0)) return H.rejected(`${r.source} 价格参数域异常`);
      if (r.high < Math.max(r.price, r.low) || r.low > Math.min(r.price, r.high))
        return H.rejected(`${r.source} 高低价包络异常`);
      const change = r.price - prev, changePct = change / prev * 100,
        amplitudePct = (r.high - r.low) / prev * 100;
      if (!near(r.claimedChange, change, 0.011) || !near(r.claimedChangePct, changePct, 0.11) ||
          !near(r.claimedAmplitudePct, amplitudePct, 0.11))
        return H.rejected(`${r.source} 声称涨跌额/涨幅/振幅与同口径前收复核不符`,
          { source: r.source, change, changePct, amplitudePct });
      computed.push({ source: r.source, change, changePct, amplitudePct });
    }
    return H.pass({ code: [...codes][0], day: [...days][0], prevClose: prev, rows: computed },
      [{ name: 'same-prev-close', ok: true }, { name: 'change-recompute', ok: true }]);
  },

  MD21: (H, p) => {
    const miss = missFields(p, ['code', 'volumeShares', 'claimedVolumeLots', 'claimedUnit']);
    if (miss.length) return H.missing(miss);
    if (!code6(p.code)) return H.rejected('code 须六位数字');
    const board = /^(688|689)/.test(p.code) ? 'star' : p.code === '302132' || /^(300|301)/.test(p.code) ? 'chinext'
      : /^(4|8|920)/.test(p.code) ? 'bse' : 'main';
    if (p.board !== undefined && p.board !== board)
      return H.rejected(`板块串项：${p.code} 为 ${board}，入参 ${p.board}`);
    if (!Number.isSafeInteger(p.volumeShares) || p.volumeShares < 0)
      return H.rejected('volumeShares 须非负整数（原始股数精度）');
    if (p.claimedUnit !== 'lots') return H.rejected(`单位串项：claimedVolumeLots 须以手(lots)计，入参 ${p.claimedUnit}`);
    const lots = p.volumeShares / 100, remainder = p.volumeShares % 100;
    if (!near(p.claimedVolumeLots, lots, 1e-9))
      return H.rejected(board === 'star' && remainder !== 0
        ? `科创板原始量 ${p.volumeShares} 股含 ${remainder} 股零头，折手 ${p.claimedVolumeLots} 丢失精度（应 ${lots}）`
        : `声称 ${p.claimedVolumeLots} 手≠复核 ${lots} 手（1手=100股）`,
        { volumeShares: p.volumeShares, lots, remainderShares: remainder, board });
    if (fin(p.rawVolume) && p.rawVolume !== p.volumeShares)
      return H.rejected('rawVolume 与 volumeShares 不一致（原始精度被改写）');
    return H.pass({ code: p.code, board, volumeShares: p.volumeShares, lots, remainderShares: remainder },
      [{ name: 'share-lot-convert', ok: true }]);
  },

  MD23: (H, p) => {
    const miss = missFields(p, ['code', 'day', 'volumeShares', 'floatShares', 'floatSharesDay', 'claimedTurnoverPct']);
    if (miss.length) return H.missing(miss);
    if (!code6(p.code) || !dayOk(p.day) || !dayOk(p.floatSharesDay)) return H.rejected('code/day 参数域异常');
    if (p.floatSharesDay > p.day) return H.rejected('流通盘时点晚于交易日：未来股本');
    if (!fin(p.volumeShares) || p.volumeShares < 0) return H.rejected('volumeShares 须非负数（股）');
    if (!fin(p.floatShares) || p.floatShares <= 0) return H.rejected('floatShares 须正数（股）');
    if (fin(p.totalShares) && p.floatShares > p.totalShares) return H.rejected('流通股本超过总股本');
    const r = T3.turnover(p.volumeShares, p.floatShares);
    if (r.kind === 'missing') return H.rejected(`换手率不可算：${r.reason}`);
    if (!near(p.claimedTurnoverPct, r.value, 0.011))
      return H.rejected(`声称换手率 ${p.claimedTurnoverPct}%≠复核 ${r.value.toFixed(4)}%（量/流通盘）`,
        { turnoverPct: r.value, floatSharesDay: p.floatSharesDay });
    return H.pass({ code: p.code, day: p.day, turnoverPct: r.value, kind: r.kind, floatSharesDay: p.floatSharesDay },
      [{ name: 'turnover-recompute', ok: true }, { name: 'float-asof', ok: true }]);
  },

  MD24: (H, p) => {
    const miss = missFields(p, ['code', 'elapsedMinutes', 'volumeShares',
      'baselinePerMinute', 'claimedVolumeRatio']);
    if (miss.length) return H.missing(miss);
    if (!code6(p.code)) return H.rejected('code 须六位数字');
    if (p.ratioKind !== undefined && p.ratioKind !== 'volume-ratio')
      return H.rejected(`口径串项：本条量比(volume-ratio)，入参 ${p.ratioKind}（换手率不得冒充量比）`);
    if (!fin(p.elapsedMinutes) || p.elapsedMinutes <= 0 || p.elapsedMinutes > 240)
      return H.rejected('elapsedMinutes 须在 (0,240]（全天交易分钟）');
    if (!fin(p.volumeShares) || p.volumeShares < 0) return H.rejected('volumeShares 须非负数');
    if (!fin(p.baselinePerMinute) || p.baselinePerMinute <= 0)
      return H.rejected('baselinePerMinute 须正数（基准期每分钟均量）');
    const curPerMinute = p.volumeShares / p.elapsedMinutes;
    const r = T3.volumeRatio(curPerMinute, p.baselinePerMinute);
    if (r.kind === 'missing') return H.rejected(`量比不可算：${r.reason}`);
    if (!near(p.claimedVolumeRatio, r.value, 0.011)) {
      const turnoverPct = fin(p.floatShares) && p.floatShares > 0
        ? p.volumeShares / p.floatShares * 100 : null;
      return H.rejected(turnoverPct !== null && near(p.claimedVolumeRatio, turnoverPct, 0.011)
        ? `声称量比 ${p.claimedVolumeRatio} 实为换手率 ${turnoverPct.toFixed(4)}%：倍数混用`
        : `声称量比 ${p.claimedVolumeRatio}≠复核 ${r.value.toFixed(4)}（现均量/基准均量）`,
        { volumeRatio: r.value, curPerMinute, turnoverPct });
    }
    return H.pass({ code: p.code, volumeRatio: r.value, curPerMinute, kind: r.kind },
      [{ name: 'volume-ratio-recompute', ok: true }]);
  },

  MD33: (H, p) => {
    const miss = missFields(p, ['code', 'asOfDay', 'source', 'bars', 'unknowns', 'claimedLatestDay', 'claimedLatestClose']);
    if (miss.length) return H.missing(miss);
    if (!code6(p.code) || !dayOk(p.asOfDay)) return H.rejected('code/asOfDay 参数域异常');
    if (!nonEmptyStr(p.source)) return H.rejected('须标明公开来源 source');
    if (!Array.isArray(p.bars) || !p.bars.length) return H.rejected('bars 须非空日线数组');
    if (!Array.isArray(p.unknowns)) return H.rejected('unknowns 须为数组（未知项显式提示，无未知填 []）');
    const v = T2.validateBars(p.bars, p.code);
    if (!v.ok) return H.rejected('日线全部无效/串股，无最近有效收盘');
    if (v.bars.length !== p.bars.length)
      return H.rejected(`日线含 ${p.bars.length - v.bars.length} 根无效/串股/重复根，不得静默剔除后冒充完整`);
    const latest = v.bars[v.bars.length - 1];
    if (latest.date > p.asOfDay) return H.rejected('最近收盘日晚于 asOfDay：未来日线');
    if (p.claimedLatestDay !== latest.date || !near(p.claimedLatestClose, latest.close, 1e-9))
      return H.rejected(`声称最近收盘 ${p.claimedLatestDay}/${p.claimedLatestClose}≠复核 ${latest.date}/${latest.close}`,
        { latestDay: latest.date, latestClose: latest.close });
    if (v.bars.some(b => b.volume === null) && !p.unknowns.includes('volume'))
      return H.rejected('成交量缺失未在 unknowns 提示（缺失不得填零/隐瞒）');
    const stale = latest.date < p.asOfDay;
    if (stale && (p.claimedRealtime === true || p.freshness === 'realtime'))
      return H.rejected('旧收盘冒充实时');
    return H.pass({ code: p.code, source: p.source, latestDay: latest.date, latestClose: latest.close,
      barCount: v.bars.length, unknowns: p.unknowns, freshness: stale ? 'recent-close' : 'same-day-close' },
      [{ name: 'bars-validate', ok: true }, { name: 'latest-close-recompute', ok: true }],
      '最近有效收盘/日线与来源日期、未知提示复核通过；公开源真伪未验');
  },

  FLOW04: (H, p) => chainCheck(H, p, ['pool', 'detail'], 'poolId'),
  FLOW05: (H, p) => chainCheck(H, p, ['detail', 'evidence'], 'detailId'),

  // ================= 模块08 =================
  C07: (H, p) => {
    const miss = missFields(p, ['channel', 'rules', 'configVersion', 'currentVersion', 'confirmed']);
    if (miss.length) return H.missing(miss);
    if (p.channel !== 'feishu-private' || changesRoute(p))
      return H.rejected('仅允许本人私密飞书，禁止重发或换通道');
    if (!Array.isArray(p.rules) || !p.rules.length) return H.rejected('rules 须非空数组');
    if (typeof p.confirmed !== 'boolean') return H.rejected('confirmed 须布尔');
    const conflict = T6.configConflict(p.configVersion, p.currentVersion);
    if (conflict.conflict)
      return H.rejected('配置版本冲突，须重读后编辑（禁止静默覆盖）', conflict);
    const ids = p.rules.map(r => r?.id);
    if (ids.some(id => !nonEmptyStr(id)) || new Set(ids).size !== ids.length)
      return H.rejected('规则 id 缺失/重复');
    if (p.rules.some(r => typeof r.enabled !== 'boolean' || r.visibility !== 'private' || changesRoute(r)))
      return H.rejected('推送规则仅允许本人私密通道');
    const enabledIds = p.rules.filter(r => r.enabled).map(r => r.id).sort();
    if (Array.isArray(p.claimedEnabledRuleIds) &&
        JSON.stringify([...p.claimedEnabledRuleIds].sort()) !== JSON.stringify(enabledIds))
      return H.rejected('声称实际推送范围与启用规则复核不一致', { enabledIds });
    if ((p.willSend === true || p.claimSent === true || p.sent === true) && p.confirmed !== true)
      return H.rejected('未经确认不得外发');
    if ((p.claimSent === true || p.sent === true) && !isObj(p.receipt))
      return H.rejected('声称已实发但无回执证据');
    return H.pass({ channel: p.channel, enabledIds, configVersion: p.configVersion, confirmed: p.confirmed },
      [{ name: 'push-scope-recompute', ok: true }, { name: 'config-version', ok: true }],
      '推送偏好范围/版本/确认门禁复核通过；真实实发未验');
  },

  C25: (H, p) => {
    const miss = missFields(p, ['routes', 'edit', 'onFailure', 'onTimeout']);
    if (miss.length) return H.missing(miss);
    if (!Array.isArray(p.routes) || p.routes.length !== 1)
      return H.rejected('仅保留本人一条私密通道');
    const route = p.routes[0];
    if (route?.kind !== 'private' || route.audience !== 'owner' || route.ownerBound !== true ||
        !channelRef(route.channelId) || changesRoute(route))
      return H.rejected('须核对本人绑定、私密目标和通道版本');
    if (!isObj(p.edit)) return H.rejected('edit 须对象');
    const editMiss = missFields(p.edit, ['channelId', 'expectedVersion', 'currentVersion', 'verified']);
    if (editMiss.length) return H.missing(editMiss.map(k => `edit.${k}`));
    if (route.channelId !== p.edit.channelId) return H.rejected('编辑目标通道不在路由表（串通道）');
    const conflict = T6.configConflict(p.edit.expectedVersion, p.edit.currentVersion);
    if (conflict.conflict) return H.rejected('编辑版本冲突，须重读', conflict);
    if (p.edit.verified !== true) return H.rejected('通道编辑未验证不得生效');
    if (p.onFailure !== 'stop') return H.rejected(`失败处置串项：${p.onFailure}（须 stop，禁止自动重发/换通道）`);
    if (p.onTimeout !== 'stop') return H.rejected(`超时处置串项：${p.onTimeout}（须 stop，禁止自动重发/换通道）`);
    if (changesRoute(p) || changesRoute(p.edit))
      return H.rejected('禁止自动重发或失败换通道');
    return H.pass({ routes: p.routes.map(r => ({ channelId: r.channelId, kind: r.kind })),
      editChannelId: p.edit.channelId },
      [{ name: 'private-owner-binding', ok: true }, { name: 'no-auto-retry', ok: true }],
      '已核对私密路由、版本与停止发送条件。真实绑定和实发未验');
  },

  RT094: (H, p) => {
    return routeCheck(H, p, '/api/settings/feishu', [{ method: 'GET', letter: 'T' }]);
  },

  RT103: (H, p) => {
    if (p.route !== undefined && p.route !== '/api/test-push')
      return H.rejected(`路由串项：本条 /api/test-push，入参 ${p.route}`);
    if (p.method !== undefined && (typeof p.method !== 'string' || p.method.trim().toUpperCase() !== 'POST'))
      return H.rejected(`方法串项：本条仅 POST，入参 ${p.method}`);
    if (p.purpose !== undefined && p.purpose !== 'test-push')
      return H.rejected(`用途串项：本条 test-push，入参 ${p.purpose}（正式推送不得借测试通道）`);
    const miss = missFields(p, ['role', 'channelId', 'channelKind', 'confirm', 'idempotencyKey']);
    if (miss.length) return H.missing(miss);
    if (normalizeRole(p.role) !== 'edit') return H.rejected(`测试推送须 edit 角色，实际 ${p.role}（期望 E）`);
    if (p.authenticated === false || (p.sessionRole !== undefined && p.sessionRole !== 'edit'))
      return H.rejected('身份与会话不一致');
    if (p.channelKind !== 'private' || !channelRef(p.channelId) || changesRoute(p))
      return H.rejected('仅能核对本人私密通道，拒绝换道和重发');
    if (p.confirm !== true) return H.rejected('测试推送可能实发，须 confirm=true');
    if (!nonEmptyStr(p.idempotencyKey)) return H.rejected('idempotencyKey 须非空（防重复实发）');
    if (p.claimSent === true) {
      if (!isObj(p.receipt) || !nonEmptyStr(p.receipt.messageId))
        return H.rejected('声称已实发但无 messageId 回执');
      if (p.receipt.channelId !== p.channelId) return H.rejected('回执通道与目标通道不一致（串通道）');
      if (!['sent', 'delivered', 'read'].includes(p.receipt.status))
        return H.rejected(`回执状态 ${p.receipt.status} 不支持已实发声称`);
    }
    return H.pass({ route: '/api/test-push', channelId: p.channelId, channelKind: p.channelKind,
      receiptStatus: p.receipt?.status ?? null },
      [{ name: 'test-push-gate', ok: true }], '测试推送门禁校验通过；未真实执行/回执真伪未验');
  },

  SYS14: (H, p) => {
    const miss = missFields(p, ['events', 'queueDepth', 'queueCapacity', 'claimedHealth']);
    if (miss.length) return H.missing(miss);
    if (!Array.isArray(p.events) || !p.events.length) return H.rejected('events 须非空数组');
    if (!Number.isSafeInteger(p.queueDepth) || p.queueDepth < 0 ||
        !Number.isSafeInteger(p.queueCapacity) || p.queueCapacity <= 0)
      return H.rejected('queueDepth/queueCapacity 参数域异常');
    if (!['healthy', 'degraded', 'down'].includes(p.claimedHealth))
      return H.rejected(`claimedHealth 串项：${p.claimedHealth}`);
    for (const e of p.events) {
      if (!['notify-failure', 'queue-blocked', 'resource'].includes(e?.kind))
        return H.rejected(`事件类别串项：${e?.kind}`);
      if (!fin(e.at) || !['warning', 'critical'].includes(e.severity))
        return H.rejected('事件须 at + severity warning/critical');
      if (e.alarmRecorded !== true) return H.rejected(`${e.kind} 事件未记录报警`);
      if (!nonEmptyStr(e.action) && e.escalated !== true)
        return H.rejected(`${e.kind} 事件无自愈动作且未升级（记录自愈缺失）`);
      if (e.recoveredAt !== undefined && (!fin(e.recoveredAt) || e.recoveredAt < e.at))
        return H.rejected('recoveredAt 早于事件时点');
    }
    const unresolvedCritical = p.events.filter(e => e.severity === 'critical' && !fin(e.recoveredAt));
    const queueBlocked = p.queueDepth >= p.queueCapacity;
    if (queueBlocked && !p.events.some(e => e.kind === 'queue-blocked'))
      return H.rejected('队列已满却无 queue-blocked 报警事件');
    const health = unresolvedCritical.length || queueBlocked ? 'down'
      : p.events.some(e => !fin(e.recoveredAt)) ? 'degraded' : 'healthy';
    if (p.claimedHealth !== health)
      return H.rejected(`声称健康 ${p.claimedHealth}≠复核 ${health}（未恢复事件 ${p.events.filter(e => !fin(e.recoveredAt)).length}）`,
        { health, unresolvedCritical: unresolvedCritical.length, queueBlocked });
    return H.pass({ health, events: p.events.length, queueDepth: p.queueDepth, queueCapacity: p.queueCapacity },
      [{ name: 'alarm-health-recompute', ok: true }], '报警/队列/自愈记录复核通过；真实运行未验');
  },

  SYS23: (H, p) => {
    if (p.pending !== undefined || changesRoute(p)) return H.rejected('须分别核对重启前后的记录，不得重发或改道');
    const miss = missFields(p, ['sentBeforeRestart', 'pendingAfterRestart', 'claimedResendIds']);
    if (miss.length) return H.missing(miss);
    if (!Array.isArray(p.sentBeforeRestart) || !Array.isArray(p.pendingAfterRestart) ||
        !Array.isArray(p.claimedResendIds)) return H.rejected('三组清单须数组');
    const seen = Object.create(null), recipientOf = Object.create(null);
    for (const s of p.sentBeforeRestart) {
      if (!nonEmptyStr(s?.idempotencyKey) || !nonEmptyStr(s?.digest) || !nonEmptyStr(s?.recipientId))
        return H.rejected('已发记录须 idempotencyKey+digest+recipientId');
      if (recipientOf[s.idempotencyKey] !== undefined && recipientOf[s.idempotencyKey] !== s.recipientId)
        return H.rejected('重启前同键收件人冲突');
      if (seen[s.idempotencyKey] !== undefined && seen[s.idempotencyKey] !== s.digest)
        return H.rejected('重启前同键异摘要：账本冲突');
      seen[s.idempotencyKey] = s.digest; recipientOf[s.idempotencyKey] = s.recipientId;
    }
    const compensate = [], pendingKeys = new Set(), pendingIds = new Set();
    for (const q of p.pendingAfterRestart) {
      if (!nonEmptyStr(q?.id) || !nonEmptyStr(q?.idempotencyKey) ||
          !nonEmptyStr(q?.digest) || !nonEmptyStr(q?.recipientId))
        return H.rejected('待发记录须 id+idempotencyKey+digest+recipientId');
      if (q.recipientId !== 'owner' || q.channelKind !== 'private' || changesRoute(q) || q.compensate === true ||
          pendingKeys.has(q.idempotencyKey) || pendingIds.has(q.id))
        return H.rejected('重启后仅保留本人私密任务，通知编号和去重键不得重复');
      pendingKeys.add(q.idempotencyKey);
      pendingIds.add(q.id);
      if (recipientOf[q.idempotencyKey] !== undefined && recipientOf[q.idempotencyKey] !== q.recipientId)
        return H.rejected(`同键收件人变化（防错收件人）：${q.id}`);
      const d = T6.idempotency(seen, q.idempotencyKey, q.digest);
      if (d.decision === 'conflict') return H.rejected(`同键异摘要冲突，禁止补偿重发：${q.id}`);
      // A missing success receipt does not prove that no request went out.
      if (d.decision === 'first' && q.attempted === false && q.status === 'queued' &&
          (q.attemptCount === undefined || q.attemptCount === 0) &&
          (q.sent === undefined || q.sent === false)) compensate.push(q.id);
    }
    if (JSON.stringify([...p.claimedResendIds].sort()) !== JSON.stringify([...compensate].sort()))
      return H.rejected('仅明确未尝试且仍在队列中的任务可首次派发，失败和未知均不得补发',
        { compensateIds: compensate });
    return H.pass({ sentBefore: p.sentBeforeRestart.length, pending: p.pendingAfterRestart.length,
      compensateIds: compensate },
      [{ name: 'restart-dedupe', ok: true }, { name: 'recipient-guard', ok: true }],
      '重启防重/收件人/补偿清单复核通过；真实重启未验');
  },

  SYS24: (H, p) => {
    const miss = missFields(p, ['status', 'claimedState']);
    if (miss.length) return H.missing(miss);
    const STATES = ['pending', 'sent', 'delivered', 'read', 'failed', 'expired', 'unknown'];
    if (!STATES.includes(p.status)) return H.rejected(`回执状态串项：${p.status}`);
    if (!STATES.includes(p.claimedState)) return H.rejected(`声称状态串项：${p.claimedState}`);
    if (p.prevStatus !== undefined) {
      const t = T2.receiptTransition(p.prevStatus, p.status);
      if (!t.ok) return H.rejected(`非法回执迁移 ${p.prevStatus}→${p.status}`);
    }
    const gw = p.gatewayAcceptedAt, dev = p.deviceReceivedAt;
    if (gw !== undefined && !fin(gw)) return H.rejected('gatewayAcceptedAt 须 epoch ms');
    if (dev !== undefined && !fin(dev)) return H.rejected('deviceReceivedAt 须 epoch ms');
    if (fin(gw) && fin(dev) && dev < gw) return H.rejected('设备实收早于网关受理');
    // 网关受理(sent)≠设备实收(delivered/read)；unknown 不得冒充失败/送达；failed 须原因。
    if (['sent', 'delivered', 'read'].includes(p.status) && !fin(gw))
      return H.rejected(`${p.status} 无网关受理时点证据`);
    if (['delivered', 'read'].includes(p.status) && !fin(dev))
      return H.rejected(`${p.status} 无设备实收时点（网关受理不等于实收）`);
    if (p.status === 'failed' && !nonEmptyStr(p.failureReason))
      return H.rejected('failed 须 failureReason');
    if (p.status === 'failed' && fin(dev)) return H.rejected('已设备实收却标 failed');
    if (p.claimedState !== p.status)
      return H.rejected(p.status === 'unknown'
        ? `未知回执冒充 ${p.claimedState}（未知须如实标 unknown）`
        : `声称 ${p.claimedState}≠回执 ${p.status}（网关受理/失败/未知/实收须区分）`,
        { status: p.status, gatewayAccepted: fin(gw), deviceReceived: fin(dev) });
    return H.pass({ status: p.status, gatewayAccepted: fin(gw), deviceReceived: fin(dev) },
      [{ name: 'receipt-state-distinguish', ok: true }]);
  },

  FLOW07: (H, p) => {
    const r = chainCheck(H, p, ['risk', 'notify'], 'riskId');
    if (r.state !== 'partial') return r;
    const risk = p.chain.find(x => x.stage === 'risk'), notify = p.chain.find(x => x.stage === 'notify');
    if (risk.severity !== undefined && notify.severity !== undefined && risk.severity !== notify.severity)
      return H.rejected('风险与通知 severity 不一致');
    if (notify.channelKind !== 'private' || changesRoute(p) || changesRoute(notify) ||
        (notify.recipientId !== undefined && notify.recipientId !== 'owner'))
      return H.rejected('风险通知仅允许本人私密通道');
    return r;
  },
  FLOW08: (H, p) => {
    const r = chainCheck(H, p, ['notify', 'tracking'], 'notifyId');
    if (r.state !== 'partial') return r;
    const notify = p.chain.find(x => x.stage === 'notify'), tracking = p.chain.find(x => x.stage === 'tracking');
    if (notify.channelKind !== 'private' || changesRoute(p) || changesRoute(notify) ||
        (notify.recipientId !== undefined && notify.recipientId !== 'owner'))
      return H.rejected('持续跟踪仅能衔接本人私密通知');
    if (tracking.status !== undefined && tracking.status !== 'active' && p.claimedContinuous === true)
      return H.rejected('跟踪已非 active 却声称持续跟踪');
    if (tracking.nextCheckAt !== undefined && (!fin(tracking.nextCheckAt) || tracking.nextCheckAt <= notify.at))
      return H.rejected('持续跟踪 nextCheckAt 须晚于通知时点');
    return r;
  },

  // ================= 模块10 =================
  UI06: (H, p) => {
    // C16 验证码：只收脱敏/ticket/状态，原始验证码明文入参即拒绝（不回显）。
    if (p.code !== undefined || p.otp !== undefined)
      return H.rejected('原始验证码不得入参/回显，只收 ticket 与验证状态');
    const miss = missFields(p, ['step', 'purpose', 'masked', 'ticket', 'now', 'expiresAt']);
    if (miss.length) return H.missing(miss);
    const PATHS = { rebind: ['issue', 'verify', 'rebind'], recovery: ['issue', 'verify', 'recovery'] };
    if (!['issue', 'verify', 'rebind', 'recovery'].includes(p.step))
      return H.rejected(`步骤串项：${p.step}`);
    if (!['bind-phone', 'change-password', 'forgot', 'rebind-phone'].includes(p.purpose))
      return H.rejected(`验证码用途串项：${p.purpose}`);
    if (p.step === 'rebind' && p.purpose !== 'rebind-phone')
      return H.rejected('换绑步骤用途须 rebind-phone（防用途串用）');
    if (typeof p.masked !== 'string' || !p.masked.includes('*'))
      return H.rejected('手机号只收脱敏 masked');
    if (!nonEmptyStr(p.ticket)) return H.rejected('ticket 须非空（签发绑定）');
    if (!fin(p.now) || !fin(p.expiresAt)) return H.rejected('now/expiresAt 须 epoch ms');
    if (Array.isArray(p.steps)) {
      const path = PATHS[p.steps.includes('recovery') ? 'recovery' : 'rebind'];
      if (JSON.stringify(p.steps) !== JSON.stringify(path.slice(0, p.steps.length)))
        return H.rejected('签发→验证→换绑/恢复步骤乱序');
      if (p.steps[p.steps.length - 1] !== p.step) return H.rejected('step 与 steps 末步不一致');
    }
    if (p.step !== 'issue' && p.now > p.expiresAt) return H.rejected('验证码已过期');
    if (p.attempts !== undefined && (!Number.isSafeInteger(p.attempts) || p.attempts < 0 || p.attempts > 5))
      return H.rejected('验证尝试次数超限（≤5）');
    if (['rebind', 'recovery'].includes(p.step) && p.verified !== true)
      return H.rejected('未验证通过不得换绑/恢复');
    if (p.step === 'rebind') {
      if (typeof p.newMasked !== 'string' || !p.newMasked.includes('*'))
        return H.missing(['newMasked（换绑新号脱敏）']);
      if (p.newMasked === p.masked) return H.rejected('换绑新旧号码相同');
    }
    if (p.ownershipVerified === true) return H.rejected('ownershipVerified 契约恒 false，不得声称已验归属');
    if ((p.claimSent === true || p.sent === true) && !isObj(p.receipt)) return H.rejected('声称已签发实发但无回执');
    return H.pass({ step: p.step, purpose: p.purpose, masked: p.masked },
      [{ name: 'otp-flow', ok: true }], '验证码签发/验证/换绑/恢复流程门禁复核通过；真实签发未验');
  },

  UI12: (H, p) => {
    if (!Array.isArray(p.items)) return H.missing(['items[{id,revision,readbackRevision,idempotencyKey,status}]']);
    const EXPECTED = ['C07', 'C08', 'C09', 'C10', 'C11', 'C25', 'risk-patrol'];
    const ids = p.items.map(x => x?.id);
    if (new Set(ids).size !== ids.length) return H.rejected('迁移条目 id 重复');
    const missingIds = EXPECTED.filter(id => !ids.includes(id));
    const extra = ids.filter(id => !EXPECTED.includes(id));
    if (missingIds.length || extra.length)
      return H.rejected(`迁移清单串项/缺项：缺 ${missingIds.join('、') || '无'}，多 ${extra.join('、') || '无'}`,
        { expected: EXPECTED, actual: ids });
    for (const it of p.items) {
      if (!Number.isSafeInteger(it.revision) || it.revision < 0)
        return H.rejected(`${it.id} revision 须非负整数`);
      if (!nonEmptyStr(it.idempotencyKey)) return H.rejected(`${it.id} 缺 idempotencyKey`);
      if (it.method !== undefined && String(it.method).toUpperCase() !== 'POST')
        return H.rejected(`${it.id} 写链方法串项：${it.method}`);
      if (it.status === 'migrated') {
        if (it.readbackRevision === undefined) return H.rejected(`${it.id} 声称已迁移但无写入回执回读`);
        if (it.readbackRevision !== it.revision)
          return H.rejected(`${it.id} 回读 revision ${it.readbackRevision}≠写入 ${it.revision}`);
      } else if (it.status !== 'pending') return H.rejected(`${it.id} status 串项：${it.status}`);
    }
    const migrated = p.items.filter(x => x.status === 'migrated').length;
    if (fin(p.claimedMigratedCount) && p.claimedMigratedCount !== migrated)
      return H.rejected(`声称已迁移 ${p.claimedMigratedCount}≠复核 ${migrated}`, { migrated });
    return H.pass({ total: EXPECTED.length, migrated, pending: EXPECTED.length - migrated },
      [{ name: 'write-receipt-readback', ok: true }],
      'C07–C11/C25/风险巡检写入回执迁移清单复核通过；后端真伪未验');
  },

  UI13: (H, p) => {
    if (!Array.isArray(p.chains) || !p.chains.length)
      return H.missing(['chains[{id,route,idempotencyKey,digest,firstResultId,replayResultId,writeCount,readbackVerified}]']);
    const ids = p.chains.map(c => c?.id);
    if (ids.some(id => !nonEmptyStr(id)) || new Set(ids).size !== ids.length)
      return H.rejected('写链 id 缺失/重复（须逐项迁移）');
    const seen = {};
    for (const c of p.chains) {
      if (!nonEmptyStr(c.route) || !c.route.startsWith('/api/'))
        return H.rejected(`${c.id} route 须 /api/ 写链`);
      if (!nonEmptyStr(c.idempotencyKey) || !nonEmptyStr(c.digest))
        return H.rejected(`${c.id} 缺 idempotencyKey/digest`);
      const d = T6.idempotency(seen, c.idempotencyKey, c.digest);
      if (d.decision === 'conflict') return H.rejected(`${c.id} 同幂等键异摘要冲突`);
      if (d.decision === 'duplicate') return H.rejected(`${c.id} 幂等键与他链共用（串链）`);
      seen[c.idempotencyKey] = c.digest;
      if (!nonEmptyStr(c.firstResultId) || !nonEmptyStr(c.replayResultId))
        return H.rejected(`${c.id} 缺首次/重放结果（幂等未核验）`);
      if (c.replayResultId !== c.firstResultId)
        return H.rejected(`${c.id} 同键重放结果不一致（非幂等）`);
      if (c.writeCount !== 1) return H.rejected(`${c.id} writeCount=${c.writeCount}≠1（重复写入）`);
    }
    const migrated = p.chains.filter(c => c.readbackVerified === true).length;
    if (fin(p.claimedMigratedCount) && p.claimedMigratedCount !== migrated)
      return H.rejected(`声称已迁移 ${p.claimedMigratedCount}≠回读复核 ${migrated}`, { migrated });
    return H.pass({ chains: p.chains.length, migrated, idempotent: true },
      [{ name: 'idempotency-replay', ok: true }], '剩余编辑写链逐项幂等复核通过；后端真伪未验');
  },

  ACT14: (H, p) => {
    const miss = missFields(p, ['date', 'isTradingDay', 'signals', 'clients']);
    if (miss.length) return H.missing(miss);
    if (!dayOk(p.date)) return H.rejected('date 参数域异常');
    const weekday = new Date(p.date + 'T00:00:00Z').getUTCDay(); // 日历星期，6=周六
    if (weekday !== 6) return H.rejected(`${p.date} 非周六（星期${weekday}）：本条仅周六休市清除`);
    if (!Object.is(p.isTradingDay, false)) return H.rejected('周六休市 isTradingDay 须 false');
    if (!Array.isArray(p.signals)) return H.rejected('signals 须数组');
    for (const s of p.signals) {
      if (!nonEmptyStr(s?.id) || !dayOk(s?.day)) return H.rejected('信号须 id+合法 day');
      if (s.day >= p.date) return H.rejected(`信号 ${s.id} 日期 ${s.day} 非旧信号（休市日不应有当日信号）`);
      if (!['cleared', 'expired'].includes(s.status))
        return H.rejected(`旧信号 ${s.id} 未清除（status=${s.status}）`);
    }
    if (!isObj(p.clients)) return H.rejected('clients 须对象（双端）');
    for (const end of ['desktop', 'mobile']) {
      const c = p.clients[end];
      if (!isObj(c)) return H.missing([`clients.${end}（双端状态）`]);
      if (!Number.isSafeInteger(c.activeSignalCount) || c.activeSignalCount < 0)
        return H.rejected(`${end} activeSignalCount 参数域异常`);
      if (c.activeSignalCount !== 0)
        return H.rejected(`${end} 仍有 ${c.activeSignalCount} 条旧信号未清除`);
      if (!fin(c.clearedAt)) return H.rejected(`${end} 缺 clearedAt 清除时点`);
    }
    if (p.clients.desktop.activeSignalCount !== p.clients.mobile.activeSignalCount)
      return H.rejected('双端旧信号计数不一致');
    return H.pass({ date: p.date, clearedSignals: p.signals.length, desktop: 0, mobile: 0 },
      [{ name: 'saturday-clear', ok: true }, { name: 'dual-end-agree', ok: true }],
      '周六休市旧信号清除与双端状态复核通过；双端真实操作未验');
  },

  ACT15: (H, p) => {
    if (!Array.isArray(p.orders) || !p.orders.length)
      return H.missing(['orders[{orderId,side,price,limitUp,limitDown,volume,client,ruleSet,claimedFillable}]']);
    const sides = new Set(p.orders.map(o => o?.side));
    if (!sides.has('buy') || !sides.has('sell')) return H.rejected('须同时含买/卖限价约束样本');
    const ruleSets = new Set(p.orders.map(o => o?.ruleSet));
    if (!ruleSets.has('A') || !ruleSets.has('B')) return H.rejected('AB 两套原约束须齐（缺 A 或 B）');
    const byOrder = new Map(), computed = [];
    for (const o of p.orders) {
      if (!nonEmptyStr(o?.orderId)) return H.rejected('orderId 缺失');
      if (!['desktop', 'mobile'].includes(o.client)) return H.rejected(`client 串项：${o.client}（双端）`);
      if (!['A', 'B'].includes(o.ruleSet)) return H.rejected(`ruleSet 串项：${o.ruleSet}`);
      if (o.claimedFillable != null && typeof o.claimedFillable !== 'boolean')
        return H.rejected(`${o.orderId} claimedFillable 须布尔`);
      const r = T4.limitFill(o.side, o.price, o.limitUp, o.limitDown, o.volume);
      if (r.reason === 'input-invalid') return H.rejected(`${o.orderId} 限价参数域异常（side/price/limitUp/limitDown）`);
      if (r.fillable === null) return H.missing([`${o.orderId} 价量或成交依据，当前无法核验布尔声称`]);
      if (o.claimedFillable == null) return H.missing([`${o.orderId} claimedFillable`]);
      if (o.claimedFillable !== r.fillable)
        return H.rejected(`${o.orderId}(${o.client}/${o.ruleSet}) 声称可成交=${o.claimedFillable}≠原约束复核 ${r.fillable}（${r.reason ?? 'ok'}）`,
          { orderId: o.orderId, fillable: r.fillable, reason: r.reason ?? null });
      const prev = byOrder.get(o.orderId);
      if (prev && (prev.side !== o.side || prev.price !== o.price ||
          prev.limitUp !== o.limitUp || prev.limitDown !== o.limitDown ||
          prev.claimedFillable !== o.claimedFillable))
        return H.rejected(`双端同单 ${o.orderId} 约束不一致`);
      byOrder.set(o.orderId, o);
      computed.push({ orderId: o.orderId, client: o.client, ruleSet: o.ruleSet, fillable: r.fillable });
    }
    const clients = new Set(p.orders.map(o => o.client));
    if (!clients.has('desktop') || !clients.has('mobile')) return H.rejected('双端样本须齐（desktop+mobile）');
    return H.pass({ orders: computed }, [{ name: 'limit-fill-recompute', ok: true }],
      '买卖限价 AB 原约束与双端一致性复核通过；双端真实操作未验');
  },
};

// [id, module, title, level] —— 清单 /tmp/rest.json（任务所述 rest.txt 实际为 rest.json）
const DEFS = [
  ['RT072', '05', '/api/research/evidence-workbench 路由权限及异常边界 GET E、POST E', 'partial'],
  ['RT077', '05', '/api/research/observe-stock 路由权限及异常边界 POST E', 'partial'],
  ['MD19', '05', '前收、除权除息及复权基准一致', 'full'],
  ['MD20', '05', '旧缓存及新源日涨跌额、涨幅、振幅按同口径前收计算', 'full'],
  ['MD21', '05', '股手单位及科创板原始成交量精度', 'full'],
  ['MD23', '05', '流通盘时点与换手率独立复算', 'full'],
  ['MD24', '05', '分时量比复算并排除换手率倍数混用', 'full'],
  ['MD33', '05', '公开最近有效收盘及日线，带来源日期及未知提示', 'partial'],
  ['FLOW04', '05', '入池到详情 · 核同一真实样本全链标识', 'partial'],
  ['FLOW05', '05', '详情到证据 · 核同一真实样本全链标识', 'partial'],
  ['C07', '08', '自动推送偏好与实发 · 按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发', 'partial'],
  ['C25', '08', '通知路由与通道 · 仅核验本人私密通道和绑定状态。失败或超时不转发、不重复发送', 'partial'],
  ['RT094', '08', '/api/settings/feishu 路由权限及异常边界 GET T', 'partial'],
  ['RT103', '08', '/api/test-push 路由权限及异常边界 POST E', 'partial'],
  ['SYS14', '08', '通知失败、队列阻塞与资源报警，记录自愈', 'partial'],
  ['SYS23', '08', '重启后通知防重、防错收件人与补偿', 'partial'],
  ['SYS24', '08', '区分网关受理、失败、未知和设备实收', 'full'],
  ['FLOW07', '08', '风险到通知 · 核同一真实样本全链标识', 'partial'],
  ['FLOW08', '08', '通知到持续跟踪 · 核同一真实样本全链标识', 'partial'],
  ['UI06', '10', 'C16验证码签发、验证、换绑及恢复', 'partial'],
  ['UI12', '10', 'C07到C11、C25设置及风险巡检写入回执迁移', 'partial'],
  ['UI13', '10', '剩余编辑写链逐项迁移及幂等核验', 'partial'],
  ['ACT14', '10', '周六休市清除旧信号 · 双端真实操作与状态校验', 'partial'],
  ['ACT15', '10', '买卖限价AB原约束 · 双端真实操作与状态校验', 'partial'],
];

export const MOD050810_SPECS = Object.fromEntries(DEFS.map(([id, module, title, level]) => {
  const own = {
    id, module, title, level, kind: 'custom',
    passState: level === 'full' ? 'executed' : 'partial',
  };
  own.check = (spec, p, helpers) => {
    // spec 可为本规格或集成方构造的 {id,level,...}；id 不符=串项拒绝。
    const s = { ...own, ...(isObj(spec) ? spec : {}), check: own.check };
    if (isObj(spec) && spec.id !== undefined && spec.id !== id) {
      const H = makeCtx(own, helpers);
      return H.rejected(`编号串项：本条 ${id}，入参 spec.id=${spec.id}`);
    }
    s.level = own.level; s.kind = own.kind; s.id = id; s.module = module;
    const H = makeCtx(s, helpers);
    if (!isObj(p)) return H.missing(['payload 对象']);
    if (p.itemId !== undefined && p.itemId !== id)
      return H.rejected(`编号串项：本条 ${id}，入参 ${p.itemId}`);
    try {
      if (['C07','C25','RT094','RT103'].includes(id) && unsafeChannelData(p))
        return H.rejected('仅核对脱敏的私密通道证据');
      return CHECKS[id](H, p);
    } catch (e) {
      return H.rejected(`语义校验异常：${String(e?.message || e)}`);
    }
  };
  return [id, own];
}));
export const MOD050810_IDS = DEFS.map(d => d[0]);
