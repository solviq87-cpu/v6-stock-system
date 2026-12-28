// C329 逐项语义：模块06(30) + 模块03(12) + 模块02(4) = 46 条。
// 每条独立参数域/计算复核/串项拒绝（pattern、route、origin、stage、kind 等
// 本条标识不符即 rejected），不共用通用判定贴编号；共享的仅是结果构造与
// 基础类型工具。口径同 muse-wiring-semantics.mjs：
//   missing=必需入参缺失；rejected=违反参数域/串项/复核不符；
//   partial=证据/权限/复核通过但研究重跑、后端执行或真实发送未验；
//   executed=该条判定程序跑完且通过。level: full=纯判定可完全决定，
//   partial=结构/证据/权限可判、外部真伪或后端未验。正式签收归主工程。
// 阈值一律由调用方入参给出，本文件不硬编码策略阈值冒充正式规则。
import { permissionFor as permDefault, normalizeRole as normDefault } from './muse-wiring-permissions.mjs';
import { stripSensitive, isSensitiveKey } from './muse-wiring-sensitive.mjs';
import { radarEvents, sectorMove, calcSpeed, cacheGet, FRESH } from './takeover-03.mjs';
import { recordedInvalidation } from './radar-card-check.mjs';
import { sessionOf, shanghaiTradeDay } from './muse-source-speed-anomaly.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { poolState, uiState } from './takeover-02.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const posInt = v => Number.isSafeInteger(v) && v > 0;
const nonNegInt = v => Number.isSafeInteger(v) && v >= 0;
const near = (a, b, tol = 0.11) => fin(a) && fin(b) && Math.abs(a - b) <= tol;
const present = v => v !== undefined && v !== null && v !== '';

function result(id, level, state, reason, computed = null, checks = []) {
  return {
    ok: state === 'executed', state, level, id, reason,
    computed: stripSensitive(computed), checks,
    acceptance: 'not-formally-accepted',
  };
}
const missing = (id, level, fields) =>
  result(id, level, 'missing', `必需入参缺失：${fields.join('、')}`, { missingFields: fields });
const rejected = (id, level, reason, computed = null, checks = []) =>
  result(id, level, 'rejected', reason, computed, checks);
const passed = (id, level, computed, checks = [], state = 'executed', reason = '语义校验通过') =>
  result(id, level, state, reason, computed, checks);

// 入口守卫：spec 编号与本条不符、入参 itemId 串项，一律拒绝；非对象入参按缺失。
function guard(id, level, spec, p) {
  if (spec && spec.id !== undefined && spec.id !== id)
    return rejected(id, level, `规格串项：本条 ${id}，spec ${spec.id}`);
  if (!isObj(p)) return missing(id, level, ['payload 对象']);
  if (p.itemId !== undefined && p.itemId !== id)
    return rejected(id, level, `编号串项：本条 ${id}，入参 ${p.itemId}`);
  return null;
}
const need = (p, fields) => fields.filter(f => !present(p[f]));
// 研究类公共证据门：来源 + 首次可知不晚于决策（未来函数拒绝）。pattern 逐条不同。
function studyGate(id, level, p, pattern) {
  const miss = need(p, ['pattern', 'source', 'firstKnownAt', 'decisionAt']);
  if (miss.length) return missing(id, level, miss);
  if (p.pattern !== pattern)
    return rejected(id, level, `研究主题串项：本条 ${pattern}，入参 ${p.pattern}`);
  if (!fin(p.firstKnownAt) || !fin(p.decisionAt))
    return rejected(id, level, '首次可知/决策时点须为 epoch ms');
  if (p.firstKnownAt > p.decisionAt)
    return rejected(id, level, '首次可知晚于决策时点：未来函数');
  return null;
}
const studyPass = (id, level, computed, checks) =>
  passed(id, level, computed, checks, 'partial', '样本证据与复核通过；研究本身未重跑，不冒充结论');

// 路由权限：route/pairs 为本条常量；查看者越权 E 路由=泄漏拒绝，未知角色拒绝，
// 方法/路由串项拒绝；前端白名单未覆盖或严于期望字母时 partial，不冒充后端已验。
function routeCheck(id, route, pairs, spec, p, helpers) {
  const level = 'partial';
  const g = guard(id, level, spec, p); if (g) return g;
  // batch70 三份 routeCheck 收敛：route 串项、method 非字符串拒绝且 trim
  // 后大写、身份矛盾拒绝、矩阵核对至多 partial 标注仅矩阵审计。
  if (p.route !== undefined && p.route !== route)
    return rejected(id, level, `路由串项：本条 ${route}，入参 ${p.route}`);
  if (p.method !== undefined && typeof p.method !== 'string')
    return rejected(id, level, 'method 须为字符串（非字符串不强转）');
  const normalizeRole0 = helpers?.normalizeRole || normDefault;
  if (p.sessionRole !== undefined && p.role !== undefined &&
      normalizeRole0(p.sessionRole) !== normalizeRole0(p.role))
    return rejected(id, level, `身份矛盾：会话角色 ${p.sessionRole} 与自报 role ${p.role} 不符`);
  if (Object.is(p.authenticated, false) && p.role !== undefined)
    return rejected(id, level, '身份矛盾：authenticated=false 却自报 role');
  if (p.role === undefined && p.audit !== true)
    return missing(id, level, ['role（或 audit=true 做权限矩阵审计）']);
  const permissionFor = helpers?.permissionFor || permDefault;
  const normalizeRole = helpers?.normalizeRole || normDefault;
  const matrix = pairs.map(({ method, letter }) => ({
    method, letter, route,
    view: permissionFor('view', method, route).allow,
    edit: permissionFor('edit', method, route).allow,
    unknown: permissionFor('unknown', method, route).allow,
  }));
  const leaks = matrix.filter(m => (m.letter === 'E' || m.letter === 'T') && m.view);
  if (leaks.length) return rejected(id, level, `查看角色越权可达编辑路由：${route}`, { matrix });
  if (matrix.some(m => m.unknown)) return rejected(id, level, '未知角色可达：默认拒绝失效', { matrix });
  if (p.role !== undefined || p.method !== undefined) {
    const method = (p.method === undefined ? pairs[0].method : p.method.trim().toUpperCase());
    const pair = pairs.find(x => x.method === method);
    if (!pair)
      return rejected(id, level, `方法串项：${method} 不在该条 ${pairs.map(x => x.method).join('/')}`, { matrix });
    const role = normalizeRole(p.role);
    const expectAllow = ['V', 'M', 'A'].includes(pair.letter) ? role !== 'unknown' : role === 'edit';
    if (!expectAllow)
      return rejected(id, level, `角色 ${p.role ?? '未标'} 无权 ${method} ${route}（期望 ${pair.letter}）`, { matrix });
  }
  const frontendBlocked = matrix.filter(m => m.letter !== 'A' && !m.edit);
  const stricter = matrix.filter(m => (m.letter === 'V' || m.letter === 'M') && !m.view);
  const authExternal = matrix.some(m => m.letter === 'A');
  return result(id, level, 'partial',
    frontendBlocked.length
      ? '仅矩阵审计：后端期望权限已核，但该路由未入前端白名单（预览禁写/未接线），后端权限未验'
      : stricter.length ? '仅矩阵审计：前端守卫严于期望字母（查看角色不可达），后端权限未验'
      : authExternal ? '仅矩阵审计：匿名/受信路由由登录流程承接，前端守卫默认拒绝，后端权限未验'
      : '仅矩阵审计：期望权限与前端守卫一致；无真实请求/回包，后端权限未验', { matrix });
}
const routeSpec = (id, route, pairs) => ({
  level: 'partial',
  check: (spec, p, helpers) => routeCheck(id, route, pairs, spec, p, helpers),
});

// ================= 模块06 雷达（30） =================
const MOD06 = {
  // 强竞价后开盘快速转弱：强竞价样本内，窗口内回落达阈值的比例复核。
  '16.a': { level: 'partial', check(spec, p) {
    const id = '16.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'strong-auction-weakening');
    if (g) return g;
    const miss = need(p, ['auctionThresholdPct', 'weakDropPct', 'windowMinutes', 'cases', 'claimedWeakRatePct']);
    if (miss.length) return missing(id, level, miss);
    if (!fin(p.auctionThresholdPct) || !fin(p.weakDropPct) || p.weakDropPct <= 0 || !fin(p.windowMinutes) || p.windowMinutes <= 0)
      return rejected(id, level, '竞价阈值/转弱回落/窗口参数域异常');
    if (!Array.isArray(p.cases) || !p.cases.length) return rejected(id, level, 'cases 须为非空数组');
    const bad = p.cases.filter(c => !code6(c?.code) || !dayOk(c?.day) || !fin(c?.auctionPct) ||
      !fin(c?.troughPct) || !fin(c?.troughMinute) || c.troughMinute < 0 || c.troughMinute > p.windowMinutes);
    if (bad.length) return rejected(id, level, '样本须 code+day+auctionPct+troughPct+troughMinute(窗口内)');
    const strong = p.cases.filter(c => c.auctionPct >= p.auctionThresholdPct);
    if (!strong.length) return rejected(id, level, '无强竞价样本，分母为零不报率');
    const weak = strong.filter(c => c.auctionPct - c.troughPct >= p.weakDropPct);
    const weakRatePct = weak.length / strong.length * 100;
    if (!near(p.claimedWeakRatePct, weakRatePct))
      return rejected(id, level, `声称转弱率 ${p.claimedWeakRatePct}% 与复核 ${weakRatePct.toFixed(2)}% 不符`, { weakRatePct });
    return studyPass(id, level, { strongCount: strong.length, weakCount: weak.length, weakRatePct },
      [{ name: 'weak-rate-recompute', ok: true }]);
  } },
  // 竞价信号有效窗口与失败特征：各窗口命中率复核，最优窗口须为最高率（并列取最短）。
  '16.b': { level: 'partial', check(spec, p) {
    const id = '16.b', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'auction-valid-window');
    if (g) return g;
    const miss = need(p, ['buckets', 'failureFeatures', 'claimedBestWindowMinutes']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.buckets) || p.buckets.length < 2) return rejected(id, level, 'buckets 须至少两个窗口');
    const bad = p.buckets.filter(b => !fin(b?.windowMinutes) || b.windowMinutes <= 0 ||
      !posInt(b?.denominator) || !nonNegInt(b?.numerator) || b.numerator > b.denominator);
    if (bad.length) return rejected(id, level, '窗口须 windowMinutes>0 且 0≤分子≤分母');
    const wins = p.buckets.map(b => b.windowMinutes);
    if (new Set(wins).size !== wins.length) return rejected(id, level, '窗口重复');
    if (!Array.isArray(p.failureFeatures) || !p.failureFeatures.length ||
        new Set(p.failureFeatures).size !== p.failureFeatures.length)
      return rejected(id, level, 'failureFeatures 须非空且无重复');
    const rates = p.buckets.map(b => ({ windowMinutes: b.windowMinutes, ratePct: b.numerator / b.denominator * 100 }));
    for (const b of p.buckets)
      if (fin(b.claimedRatePct) && !near(b.claimedRatePct, b.numerator / b.denominator * 100))
        return rejected(id, level, `窗口 ${b.windowMinutes} 声称命中率与复核不符`, { rates });
    const best = [...rates].sort((a, b) => b.ratePct - a.ratePct || a.windowMinutes - b.windowMinutes)[0];
    if (p.claimedBestWindowMinutes !== best.windowMinutes)
      return rejected(id, level, `声称最优窗口 ${p.claimedBestWindowMinutes}≠复核 ${best.windowMinutes}`, { rates, best });
    return studyPass(id, level, { rates, bestWindowMinutes: best.windowMinutes, failureFeatures: p.failureFeatures },
      [{ name: 'window-rate-recompute', ok: true }]);
  } },
  // 热点快速轮动：板块进出序列的切换数/平均持续/资金迁移净额复核，策略滞后对照。
  '20.a': { level: 'partial', check(spec, p) {
    const id = '20.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'hot-sector-rotation');
    if (g) return g;
    const miss = need(p, ['rotations', 'strategyLagMinutes', 'claimedSwitches', 'claimedAvgDurationMinutes']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.rotations) || p.rotations.length < 2) return rejected(id, level, 'rotations 须至少两段');
    const bad = p.rotations.filter(r => !r?.sector || !fin(r?.enteredAt) || !fin(r?.exitedAt) ||
      r.exitedAt <= r.enteredAt || !fin(r?.fundFlow));
    if (bad.length) return rejected(id, level, '轮动段须 sector+enteredAt<exitedAt+fundFlow');
    for (let i = 1; i < p.rotations.length; i++) {
      if (p.rotations[i].sector === p.rotations[i - 1].sector)
        return rejected(id, level, '相邻同板块不算切换，序列须合并');
      if (p.rotations[i].enteredAt < p.rotations[i - 1].exitedAt)
        return rejected(id, level, '轮动段时间重叠');
    }
    if (!fin(p.strategyLagMinutes) || p.strategyLagMinutes < 0) return rejected(id, level, '策略滞后须非负');
    const durations = p.rotations.map(r => (r.exitedAt - r.enteredAt) / 60000);
    const avgDurationMinutes = durations.reduce((s, v) => s + v, 0) / durations.length;
    const switches = p.rotations.length - 1;
    if (p.claimedSwitches !== switches)
      return rejected(id, level, `声称切换 ${p.claimedSwitches}≠复核 ${switches}`);
    if (!near(p.claimedAvgDurationMinutes, avgDurationMinutes, 0.01))
      return rejected(id, level, '声称平均持续与复核不符', { avgDurationMinutes });
    const fundMigrationNet = p.rotations.reduce((s, r) => s + r.fundFlow, 0);
    return studyPass(id, level, { switches, avgDurationMinutes, fundMigrationNet,
      lagExceedsDuration: p.strategyLagMinutes > avgDurationMinutes },
      [{ name: 'rotation-recompute', ok: true }]);
  } },
  // 大小盘分化：权重/小盘/成长/价值四组涨幅的极差与大小盘差复核。
  '21.a': { level: 'partial', check(spec, p) {
    const id = '21.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'size-style-divergence');
    if (g) return g;
    const miss = need(p, ['groups', 'divergenceThresholdPct', 'claimedSpreadPct', 'claimedDiverged']);
    if (miss.length) return missing(id, level, miss);
    const keys = ['large', 'small', 'growth', 'value'];
    if (!isObj(p.groups) || keys.some(k => !fin(p.groups[k])) ||
        Object.keys(p.groups).some(k => !keys.includes(k)))
      return rejected(id, level, 'groups 须恰含 large/small/growth/value 四组涨幅');
    if (!fin(p.divergenceThresholdPct) || p.divergenceThresholdPct <= 0 || typeof p.claimedDiverged !== 'boolean')
      return rejected(id, level, '分化阈值/声称结论参数域异常');
    const vals = keys.map(k => p.groups[k]);
    const spreadPct = Math.max(...vals) - Math.min(...vals);
    if (!near(p.claimedSpreadPct, spreadPct, 0.01))
      return rejected(id, level, `声称极差 ${p.claimedSpreadPct}≠复核 ${spreadPct}`, { spreadPct });
    const diverged = spreadPct >= p.divergenceThresholdPct;
    if (p.claimedDiverged !== diverged)
      return rejected(id, level, `声称分化=${p.claimedDiverged} 与阈值判定 ${diverged} 不符`, { spreadPct });
    return studyPass(id, level, { spreadPct, largeMinusSmallPct: p.groups.large - p.groups.small, diverged },
      [{ name: 'spread-recompute', ok: true }]);
  } },
  // 各策略适配范围：逐策略×环境命中率复核，最优策略声称须与复核一致。
  '21.b': { level: 'partial', check(spec, p) {
    const id = '21.b', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'strategy-regime-fit');
    if (g) return g;
    const miss = need(p, ['strategies', 'claimedBestStrategyId']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.strategies) || p.strategies.length < 2) return rejected(id, level, 'strategies 须至少两条');
    const regimes = ['large', 'small', 'growth', 'value'];
    const bad = p.strategies.filter(s => !s?.id || !regimes.includes(s?.regime) ||
      !posInt(s?.denominator) || !nonNegInt(s?.numerator) || s.numerator > s.denominator);
    if (bad.length) return rejected(id, level, '策略须 id+regime(large/small/growth/value)+0≤分子≤分母');
    if (new Set(p.strategies.map(s => s.id)).size !== p.strategies.length)
      return rejected(id, level, '策略 id 重复');
    const rates = p.strategies.map(s => ({ id: s.id, regime: s.regime, ratePct: s.numerator / s.denominator * 100 }));
    for (const s of p.strategies)
      if (fin(s.claimedRatePct) && !near(s.claimedRatePct, s.numerator / s.denominator * 100))
        return rejected(id, level, `策略 ${s.id} 声称命中率与复核不符`, { rates });
    const best = [...rates].sort((a, b) => b.ratePct - a.ratePct)[0];
    if (p.claimedBestStrategyId !== best.id)
      return rejected(id, level, `声称最优策略 ${p.claimedBestStrategyId}≠复核 ${best.id}`, { rates });
    return studyPass(id, level, { rates, bestStrategyId: best.id, regimesCovered: [...new Set(rates.map(r => r.regime))] },
      [{ name: 'fit-rate-recompute', ok: true }]);
  } },
  // 缩量反弹与放量暴跌四分类：逐段按量价与趋势位置复算标签，与声称标签比对。
  '22.b': { level: 'partial', check(spec, p) {
    const id = '22.b', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'volume-price-regime');
    if (g) return g;
    const miss = need(p, ['dropThresholdPct', 'segments']);
    if (miss.length) return missing(id, level, miss);
    if (!fin(p.dropThresholdPct) || p.dropThresholdPct <= 0) return rejected(id, level, '暴跌阈值须为正');
    if (!Array.isArray(p.segments) || !p.segments.length) return rejected(id, level, 'segments 须非空');
    const classify = s => {
      if (s.pct <= -p.dropThresholdPct && s.volumeRatio >= 1) return 'risk-release';
      if (s.pct > 0 && s.volumeRatio < 1) return 'weak-rebound';
      if (s.pct > 0 && s.volumeRatio >= 1 && s.aboveTrend === true && s.priorDownDays >= 3) return 'true-reversal';
      if (s.pct > 0 && s.volumeRatio >= 1 && s.aboveTrend === true) return 'trend-repair';
      return 'unclassified';
    };
    const bad = p.segments.filter(s => !fin(s?.pct) || !fin(s?.volumeRatio) || s.volumeRatio < 0 ||
      typeof s?.aboveTrend !== 'boolean' || !nonNegInt(s?.priorDownDays) || !s?.claimedLabel);
    if (bad.length) return rejected(id, level, '段须 pct+volumeRatio+aboveTrend+priorDownDays+claimedLabel');
    const labels = p.segments.map(classify);
    const wrong = labels.filter((l, i) => l !== p.segments[i].claimedLabel);
    if (wrong.length)
      return rejected(id, level, `分类标签复核不符 ${wrong.length} 段（缩量反弹不得标趋势修复/真实反转）`, { labels });
    const counts = {};
    for (const l of labels) counts[l] = (counts[l] || 0) + 1;
    return studyPass(id, level, { labels, counts }, [{ name: 'label-recompute', ok: true }]);
  } },
  // 政策及突发事件冲击：仅合法历史资料，逐事件来源/可知时点/类别计数复核。
  '23.a': { level: 'partial', check(spec, p) {
    const id = '23.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'policy-shock');
    if (g) return g;
    const miss = need(p, ['events', 'claimedCounts']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.events) || !p.events.length) return rejected(id, level, 'events 须非空');
    const kinds = ['policy', 'announcement', 'external'];
    const bad = p.events.filter(e => !e?.id || !kinds.includes(e?.kind) || !e?.source ||
      e.legalSource !== true || !fin(e?.firstKnownAt) || e.firstKnownAt > p.decisionAt);
    if (bad.length)
      return rejected(id, level, '事件须 id+kind(policy/announcement/external)+合法来源+首次可知不晚于决策');
    if (new Set(p.events.map(e => e.id)).size !== p.events.length) return rejected(id, level, '事件 id 重复');
    const counts = Object.fromEntries(kinds.map(k => [k, p.events.filter(e => e.kind === k).length]));
    if (!isObj(p.claimedCounts) || kinds.some(k => p.claimedCounts[k] !== counts[k]))
      return rejected(id, level, '声称类别计数与复核不符', { counts });
    return studyPass(id, level, { counts, total: p.events.length }, [{ name: 'event-count-recompute', ok: true }]);
  } },
  // 市场状态分类：调用方阈值驱动的确定性分类，声称状态须与复算一致。
  '25.a': { level: 'partial', check(spec, p) {
    const id = '25.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'market-regime');
    if (g) return g;
    const miss = need(p, ['features', 'thresholds', 'claimedState']);
    if (miss.length) return missing(id, level, miss);
    const f = p.features, t = p.thresholds;
    if (!isObj(f) || !['indexPct20d', 'breadthPct', 'volatilityPct', 'liquidityChangePct'].every(k => fin(f[k])))
      return rejected(id, level, 'features 须 indexPct20d/breadthPct/volatilityPct/liquidityChangePct');
    if (f.breadthPct < 0 || f.breadthPct > 100 || f.volatilityPct < 0)
      return rejected(id, level, '宽度须 0–100、波动非负');
    if (!isObj(t) || !['bullPct', 'bearPct', 'accelPct', 'liquidityDropPct'].every(k => fin(t[k])))
      return rejected(id, level, 'thresholds 须 bullPct/bearPct/accelPct/liquidityDropPct（调用方口径）');
    const states = ['bull', 'bear', 'range', 'weak-repair', 'strong-accel', 'ebb', 'liquidity-contraction', 'other'];
    if (!states.includes(p.claimedState)) return rejected(id, level, `claimedState 不在八状态内：${p.claimedState}`);
    let state;
    if (f.liquidityChangePct <= -t.liquidityDropPct) state = 'liquidity-contraction';
    else if (f.indexPct20d >= t.accelPct && f.breadthPct >= 70) state = 'strong-accel';
    else if (f.indexPct20d >= t.bullPct && f.breadthPct >= 55) state = 'bull';
    else if (f.indexPct20d <= -t.bearPct && f.breadthPct <= 35) state = 'bear';
    else if (f.indexPct20d > 0 && f.breadthPct < 50) state = 'weak-repair';
    else if (f.indexPct20d < 0 && f.breadthPct >= 50) state = 'ebb';
    else if (Math.abs(f.indexPct20d) < t.bullPct) state = 'range';
    else state = 'other';
    if (p.claimedState !== state)
      return rejected(id, level, `声称状态 ${p.claimedState}≠复算 ${state}`, { state });
    return studyPass(id, level, { state }, [{ name: 'regime-recompute', ok: true }]);
  } },
  RT041: routeSpec('RT041', '/api/opportunity-radar', [{ method: 'GET', letter: 'M' }, { method: 'POST', letter: 'E' }]),
  RT042: routeSpec('RT042', '/api/opportunity-radar/receiver', [{ method: 'GET', letter: 'V' }, { method: 'POST', letter: 'V' }]),
  RT081: routeSpec('RT081', '/api/research/public-sectors', [{ method: 'GET', letter: 'E' }, { method: 'POST', letter: 'E' }]),
  RT082: routeSpec('RT082', '/api/research/sector-capture-relations', [{ method: 'POST', letter: 'E' }]),
  // R01 原行情中心复用：雷达值须与原行情中心同股同日同时点同值，禁止另取一份。
  R01: { level: 'partial', check(spec, p) {
    const id = 'R01', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    if (present(p.originCenter) && p.originCenter !== 'market-center')
      return rejected(id, level, `复用来源串项：R01 须 market-center，入参 ${p.originCenter}`);
    const miss = need(p, ['code', 'day', 'originCenter', 'radar', 'origin']);
    if (miss.length) return missing(id, level, miss);
    if (!code6(p.code) || !dayOk(p.day)) return rejected(id, level, 'code/day 参数域异常');
    const r = p.radar, o = p.origin;
    if (!isObj(r) || !isObj(o) || ![r.price, r.pct, r.quoteAt, o.price, o.pct, o.quoteAt].every(fin))
      return rejected(id, level, 'radar/origin 须含 price/pct/quoteAt 数值');
    if (r.code !== undefined && r.code !== p.code || o.code !== undefined && o.code !== p.code)
      return rejected(id, level, '串股：radar/origin 代码与本条不一致');
    if (r.quoteAt !== o.quoteAt) return rejected(id, level, '时点不一致：非同一报价复用');
    if (!near(r.price, o.price, 1e-9) || !near(r.pct, o.pct, 1e-9))
      return rejected(id, level, '雷达值与原行情中心不一致，疑似另取/旧值', { radar: r, origin: o });
    return passed(id, level, { code: p.code, day: p.day, quoteAt: r.quoteAt, reused: true });
  } },
  // R02 原机会雷达复用：事件身份（id/代码/类型/时点）与原雷达逐项一致。
  R02: { level: 'partial', check(spec, p) {
    const id = 'R02', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    if (present(p.originCenter) && p.originCenter !== 'opportunity-radar')
      return rejected(id, level, `复用来源串项：R02 须 opportunity-radar，入参 ${p.originCenter}`);
    const miss = need(p, ['originCenter', 'radarEvent', 'originEvent']);
    if (miss.length) return missing(id, level, miss);
    const r = p.radarEvent, o = p.originEvent;
    if (!isObj(r) || !isObj(o) || !r.id || !code6(r.code) || !r.type || !fin(r.at))
      return rejected(id, level, 'radarEvent 须 id+code(六位)+type+at');
    if (r.id !== o.id || r.code !== o.code || r.type !== o.type || r.at !== o.at)
      return rejected(id, level, '事件身份与原机会雷达不一致', { radarEvent: r, originEvent: o });
    return passed(id, level, { eventId: r.id, code: r.code, type: r.type, reused: true });
  } },
  // R03 真实扫描队列：队列逐项时序合法、代码不重复，完成数/进度复核。
  R03: { level: 'partial', check(spec, p) {
    const id = 'R03', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['queue', 'rosterCount', 'now', 'claimedProgressPct']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.queue) || !posInt(p.rosterCount) || !fin(p.now))
      return rejected(id, level, 'queue/rosterCount/now 参数域异常');
    if (p.queue.length > p.rosterCount) return rejected(id, level, '队列长度超过名册数');
    const codes = p.queue.map(q => q?.code);
    if (codes.some(c => !code6(c)) || new Set(codes).size !== codes.length)
      return rejected(id, level, '队列代码须六位且不重复入队');
    const bad = p.queue.filter(q => !['queued', 'running', 'done', 'failed'].includes(q?.status) ||
      !fin(q?.enqueuedAt) || q.enqueuedAt > p.now ||
      (q.startedAt !== undefined && (!fin(q.startedAt) || q.startedAt < q.enqueuedAt || q.startedAt > p.now)) ||
      (q.status === 'done' && (!fin(q.finishedAt) || q.finishedAt < (q.startedAt ?? q.enqueuedAt) || q.finishedAt > p.now)));
    if (bad.length) return rejected(id, level, '队列状态/时序异常（完成须有 finishedAt 且不未来）');
    const done = p.queue.filter(q => q.status === 'done').length;
    const progressPct = done / p.rosterCount * 100;
    if (!near(p.claimedProgressPct, progressPct))
      return rejected(id, level, `声称进度 ${p.claimedProgressPct}%≠复核 ${progressPct.toFixed(2)}%`, { done, progressPct });
    return passed(id, level, { queued: p.queue.length, done, progressPct });
  } },
  // R06 跨交易日数据隔离：每行数据日须等于批次日与目标日。
  R06: { level: 'full', check(spec, p) {
    const id = 'R06', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['targetDay', 'batches']);
    if (miss.length) return missing(id, level, miss);
    if (!dayOk(p.targetDay) || !Array.isArray(p.batches) || !p.batches.length)
      return rejected(id, level, 'targetDay/batches 参数域异常');
    let rows = 0;
    for (const b of p.batches) {
      if (!dayOk(b?.day) || !Array.isArray(b?.rows)) return rejected(id, level, '批次须 day+rows[]');
      if (b.day !== p.targetDay)
        return rejected(id, level, `跨日批次混入：${b.day}≠目标日 ${p.targetDay}`);
      const bad = b.rows.filter(r => !code6(r?.code) || r?.day !== b.day);
      if (bad.length) return rejected(id, level, `行数据日与批次日不一致 ${bad.length} 行（跨日污染）`);
      rows += b.rows.length;
    }
    return passed(id, level, { targetDay: p.targetDay, batches: p.batches.length, rows, isolated: true });
  } },
  // R07 进度真实性门禁：进度复算 + 声称运行中时心跳不得过期。
  R07: { level: 'full', check(spec, p) {
    const id = 'R07', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['total', 'completed', 'claimedProgressPct', 'heartbeatAt', 'now', 'staleMs', 'claimedRunning']);
    if (miss.length) return missing(id, level, miss);
    if (!posInt(p.total) || !nonNegInt(p.completed) || p.completed > p.total ||
        !fin(p.heartbeatAt) || !fin(p.now) || !fin(p.staleMs) || p.staleMs <= 0 ||
        typeof p.claimedRunning !== 'boolean')
      return rejected(id, level, 'total/completed/心跳参数域异常');
    if (p.heartbeatAt > p.now) return rejected(id, level, '心跳时点在未来');
    const progressPct = p.completed / p.total * 100;
    if (!near(p.claimedProgressPct, progressPct))
      return rejected(id, level, `声称进度 ${p.claimedProgressPct}%≠复核 ${progressPct.toFixed(2)}%`, { progressPct });
    const heartbeatAgeMs = p.now - p.heartbeatAt;
    if (p.claimedRunning && p.completed < p.total && heartbeatAgeMs > p.staleMs)
      return rejected(id, level, '声称运行中但心跳已过期，进度不可信', { progressPct, heartbeatAgeMs });
    return passed(id, level, { progressPct, heartbeatAgeMs, running: p.claimedRunning && p.completed < p.total });
  } },
  // R08 策略命中去重：同股同策略同日只计一次，唯一数声称复核。
  R08: { level: 'full', check(spec, p) {
    const id = 'R08', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['hits', 'claimedUniqueCount']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.hits) || !p.hits.length) return rejected(id, level, 'hits 须非空');
    const bad = p.hits.filter(h => !code6(h?.code) || !h?.strategyId || !dayOk(h?.day) || !fin(h?.signalAt));
    if (bad.length) return rejected(id, level, '命中须 code+strategyId+day+signalAt');
    const keys = p.hits.map(h => `${h.code}|${h.strategyId}|${h.day}`);
    const uniqueCount = new Set(keys).size;
    if (p.claimedUniqueCount !== uniqueCount)
      return rejected(id, level, `声称唯一命中 ${p.claimedUniqueCount}≠复核 ${uniqueCount}`,
        { uniqueCount, duplicateCount: p.hits.length - uniqueCount });
    const deduped = radarEvents(p.hits.map(h => ({ code: h.code, type: h.strategyId, at: h.signalAt })),
      Math.max(...p.hits.map(h => h.signalAt)));
    return passed(id, level, { total: p.hits.length, uniqueCount, duplicateCount: p.hits.length - uniqueCount, deduped: deduped.length });
  } },
  // R09 策略版本区分：同股同策略不同版本是不同命中，同版本才去重；缺版本拒绝。
  R09: { level: 'full', check(spec, p) {
    const id = 'R09', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['hits', 'claimedUniqueCount']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.hits) || !p.hits.length) return rejected(id, level, 'hits 须非空');
    const bad = p.hits.filter(h => !code6(h?.code) || !h?.strategyId || !h?.strategyVersion || !dayOk(h?.day));
    if (bad.length) return rejected(id, level, '命中须 code+strategyId+strategyVersion+day（缺版本不得混算）');
    const keys = p.hits.map(h => `${h.code}|${h.strategyId}|${h.strategyVersion}|${h.day}`);
    const uniqueCount = new Set(keys).size;
    if (p.claimedUniqueCount !== uniqueCount)
      return rejected(id, level, `声称唯一命中 ${p.claimedUniqueCount}≠按版本复核 ${uniqueCount}`, { uniqueCount });
    const versions = [...new Set(p.hits.map(h => `${h.strategyId}@${h.strategyVersion}`))];
    return passed(id, level, { total: p.hits.length, uniqueCount, versions });
  } },
  // R10 私密证据隔离：证据不得授权共享，私密证据不得进入公开清单，公开载荷无敏感键。
  R10: { level: 'partial', check(spec, p) {
    const id = 'R10', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['evidence', 'publicIds']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.evidence) || !p.evidence.length || !Array.isArray(p.publicIds))
      return rejected(id, level, 'evidence/publicIds 参数域异常');
    const bad = p.evidence.filter(e => !e?.id || !['private', 'public'].includes(e?.visibility) ||
      !Array.isArray(e?.sharedWith));
    if (bad.length) return rejected(id, level, '证据须 id+visibility(private/public)+sharedWith[]');
    if (new Set(p.evidence.map(e => e.id)).size !== p.evidence.length) return rejected(id, level, '证据 id 重复');
    if (p.evidence.some(e => e.sharedWith.length))
      return rejected(id, level, '不再支持向其他账号授权证据');
    const leaked = p.evidence.filter(e => e.visibility === 'private' && p.publicIds.includes(e.id));
    if (leaked.length)
      return rejected(id, level, `私密证据泄漏：${leaked.map(e => e.id).join('、')}`);
    if (isObj(p.publicPayload)) {
      const sensitive = Object.keys(p.publicPayload).filter(k => isSensitiveKey(k));
      if (sensitive.length) return rejected(id, level, `公开载荷含敏感键：${sensitive.join('、')}`);
    }
    return passed(id, level, { evidence: p.evidence.length,
      privateCount: p.evidence.filter(e => e.visibility === 'private').length, publicIds: p.publicIds.length });
  } },
  // R11 原雷达后台集成：端点与样本标识须与原后台一致，禁止另写一套逻辑冒充集成。
  R11: { level: 'partial', check(spec, p) {
    const id = 'R11', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['endpoint', 'sampleId', 'radarSampleId', 'duplicateLogic']);
    if (miss.length) return missing(id, level, miss);
    if (p.endpoint !== '/api/opportunity-radar')
      return rejected(id, level, `集成端点串项：R11 须 /api/opportunity-radar，入参 ${p.endpoint}`);
    if (p.sampleId !== p.radarSampleId)
      return rejected(id, level, '样本标识与原雷达后台不一致');
    if (!Object.is(p.duplicateLogic, false))
      return rejected(id, level, '存在重复实现逻辑，未真正集成原后台');
    return passed(id, level, { endpoint: p.endpoint, sampleId: p.sampleId, integrated: true },
      [], 'partial', '集成标识核对通过；原后台真实运行未验');
  } },
  // R12 全市场扫描覆盖率：已扫/名册复核，附代码清单时唯一数须与已扫数一致。
  R12: { level: 'full', check(spec, p) {
    const id = 'R12', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['rosterCount', 'scannedCount', 'claimedCoveragePct']);
    if (miss.length) return missing(id, level, miss);
    if (!posInt(p.rosterCount) || !nonNegInt(p.scannedCount) || p.scannedCount > p.rosterCount)
      return rejected(id, level, '名册/已扫数参数域异常（已扫不得超名册）');
    if (p.codes !== undefined) {
      if (!Array.isArray(p.codes) || p.codes.some(c => !code6(c)) ||
          new Set(p.codes).size !== p.codes.length)
        return rejected(id, level, 'codes 须六位且无重复');
      if (p.codes.length !== p.scannedCount)
        return rejected(id, level, `代码清单 ${p.codes.length}≠已扫数 ${p.scannedCount}`);
    }
    const coveragePct = p.scannedCount / p.rosterCount * 100;
    if (!near(p.claimedCoveragePct, coveragePct))
      return rejected(id, level, `声称覆盖率 ${p.claimedCoveragePct}%≠复核 ${coveragePct.toFixed(2)}%`, { coveragePct });
    return passed(id, level, { rosterCount: p.rosterCount, scannedCount: p.scannedCount, coveragePct });
  } },
  // R13 六大策略完整识别：恰六条、逐条已识别，未知状态不得计命中。
  R13: { level: 'partial', check(spec, p) {
    const id = 'R13', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['strategies', 'claimedRecognizedCount']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.strategies)) return rejected(id, level, 'strategies 须为数组');
    if (p.strategies.length !== 6)
      return rejected(id, level, `六大策略应为6，实际 ${p.strategies.length}`);
    const bad = p.strategies.filter(s => !s?.id || typeof s?.recognized !== 'boolean' ||
      !['hit', 'miss', 'unknown'].includes(s?.status));
    if (bad.length) return rejected(id, level, '策略须 id+recognized+status(hit/miss/unknown)');
    if (new Set(p.strategies.map(s => s.id)).size !== 6) return rejected(id, level, '策略 id 重复');
    const recognized = p.strategies.filter(s => s.recognized).length;
    if (p.claimedRecognizedCount !== recognized)
      return rejected(id, level, `声称已识别 ${p.claimedRecognizedCount}≠复核 ${recognized}`);
    if (recognized !== 6) return rejected(id, level, '六大策略未完整识别');
    const hitCount = p.strategies.filter(s => s.status === 'hit').length;
    return passed(id, level, { recognized, hitCount, unknownCount: p.strategies.filter(s => s.status === 'unknown').length });
  } },
  // R16 多策略共振增强：同一样本至少两策略命中才算共振，增强量复核。
  R16: { level: 'partial', check(spec, p) {
    const id = 'R16', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['code', 'day', 'strategies', 'singleRatePct', 'combinedRatePct',
      'claimedResonance', 'claimedEnhancementPct']);
    if (miss.length) return missing(id, level, miss);
    if (!code6(p.code) || !dayOk(p.day) || typeof p.claimedResonance !== 'boolean' ||
        !fin(p.singleRatePct) || !fin(p.combinedRatePct) ||
        p.singleRatePct < 0 || p.singleRatePct > 100 || p.combinedRatePct < 0 || p.combinedRatePct > 100)
      return rejected(id, level, 'code/day/率值参数域异常');
    if (!Array.isArray(p.strategies) || p.strategies.length < 2) return rejected(id, level, 'strategies 须至少两条');
    const bad = p.strategies.filter(s => !s?.id || typeof s?.hit !== 'boolean' ||
      (s.code !== undefined && s.code !== p.code) || (s.day !== undefined && s.day !== p.day));
    if (bad.length) return rejected(id, level, '策略命中须 id+hit 且同股同日（串样本拒绝）');
    if (new Set(p.strategies.map(s => s.id)).size !== p.strategies.length) return rejected(id, level, '策略 id 重复');
    const hitCount = p.strategies.filter(s => s.hit).length;
    const resonance = hitCount >= 2;
    if (p.claimedResonance !== resonance)
      return rejected(id, level, `声称共振=${p.claimedResonance}，实际命中 ${hitCount} 条`, { hitCount });
    const enhancementPct = p.combinedRatePct - p.singleRatePct;
    if (!near(p.claimedEnhancementPct, enhancementPct, 0.01))
      return rejected(id, level, '声称增强量与复核不符', { enhancementPct });
    return passed(id, level, { hitCount, resonance, enhancementPct });
  } },
  // R19 次日自动复盘：复盘日须为信号日后下一个交易日（按入参交易日历）。
  R19: { level: 'partial', check(spec, p) {
    const id = 'R19', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['signalDay', 'reviewDay', 'tradingDays']);
    if (miss.length) return missing(id, level, miss);
    if (!dayOk(p.signalDay) || !dayOk(p.reviewDay) || !Array.isArray(p.tradingDays) ||
        p.tradingDays.length < 2 || !p.tradingDays.every(dayOk))
      return rejected(id, level, 'signalDay/reviewDay/tradingDays 参数域异常');
    const days = [...p.tradingDays].sort();
    if (new Set(days).size !== days.length) return rejected(id, level, '交易日历重复');
    const idx = days.indexOf(p.signalDay);
    if (idx < 0 || idx === days.length - 1) return rejected(id, level, '信号日不在日历内或无次日');
    const nextDay = days[idx + 1];
    if (p.reviewDay !== nextDay)
      return rejected(id, level, `复盘日 ${p.reviewDay}≠次一交易日 ${nextDay}（自然日不算）`, { nextDay });
    if (p.reviewedAt !== undefined && !fin(p.reviewedAt)) return rejected(id, level, 'reviewedAt 须为 epoch ms');
    if (fin(p.reviewedAt))
      return passed(id, level, { signalDay: p.signalDay, reviewDay: p.reviewDay, reviewed: true });
    return passed(id, level, { signalDay: p.signalDay, reviewDay: p.reviewDay, reviewed: false },
      [], 'partial', '次日排期核对通过；自动复盘未回读，不冒充已执行');
  } },
  // R21 飞书智能联动：优先级/静音/去重决定应否通知，声称与回执须一致。
  R21: { level: 'partial', check(spec, p) {
    const id = 'R21', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['eventId', 'priority', 'thresholdPriority', 'muted', 'duplicate', 'claimedShouldNotify']);
    if (miss.length) return missing(id, level, miss);
    if (!fin(p.priority) || !fin(p.thresholdPriority) || typeof p.muted !== 'boolean' ||
        typeof p.duplicate !== 'boolean' || typeof p.claimedShouldNotify !== 'boolean')
      return rejected(id, level, '优先级/静音/去重参数域异常');
    const shouldNotify = p.priority >= p.thresholdPriority && !p.muted && !p.duplicate;
    if (p.claimedShouldNotify !== shouldNotify)
      return rejected(id, level, `声称应通知=${p.claimedShouldNotify}≠复算 ${shouldNotify}`, { shouldNotify });
    if (p.receipt !== undefined) {
      if (!isObj(p.receipt) || p.receipt.eventId !== p.eventId ||
          !['sent', 'delivered', 'failed'].includes(p.receipt.status))
        return rejected(id, level, '回执须绑定本事件且状态合法');
      if (!shouldNotify && p.receipt.status !== 'failed')
        return rejected(id, level, '不应通知却有发送回执');
      if (shouldNotify && p.receipt.status === 'failed')
        return passed(id, level, { shouldNotify, receiptStatus: 'failed' }, [], 'partial', '应通知但发送失败，未送达');
      return passed(id, level, { shouldNotify, receiptStatus: p.receipt.status });
    }
    return passed(id, level, { shouldNotify }, [], 'partial',
      shouldNotify ? '应通知判定通过；无飞书回执，不冒充已实发' : '不应通知判定通过');
  } },
  // R23 全系统回归：各套件总数守恒、汇总复核，有失败不得报通过。
  R23: { level: 'partial', check(spec, p) {
    const id = 'R23', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['suites', 'claimedTotal', 'claimedPassed', 'claimedAllPassed']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.suites) || !p.suites.length || typeof p.claimedAllPassed !== 'boolean')
      return rejected(id, level, 'suites/claimedAllPassed 参数域异常');
    const bad = p.suites.filter(s => !s?.name || !nonNegInt(s?.total) || !nonNegInt(s?.passed) ||
      !nonNegInt(s?.failed) || !nonNegInt(s?.skipped ?? 0) ||
      s.passed + s.failed + (s.skipped ?? 0) !== s.total);
    if (bad.length) return rejected(id, level, '套件须 passed+failed+skipped=total');
    if (new Set(p.suites.map(s => s.name)).size !== p.suites.length) return rejected(id, level, '套件名重复');
    const total = p.suites.reduce((s, x) => s + x.total, 0);
    const passedCount = p.suites.reduce((s, x) => s + x.passed, 0);
    const failed = p.suites.reduce((s, x) => s + x.failed, 0);
    if (p.claimedTotal !== total || p.claimedPassed !== passedCount)
      return rejected(id, level, '声称回归汇总与复核不符', { total, passed: passedCount, failed });
    const allPassed = failed === 0;
    if (p.claimedAllPassed !== allPassed)
      return rejected(id, level, `声称全通过=${p.claimedAllPassed}，实际失败 ${failed}`, { total, failed });
    if (!allPassed) return rejected(id, level, `回归未通过：失败 ${failed}`, { total, passed: passedCount, failed });
    return passed(id, level, { total, passed: passedCount, failed, suites: p.suites.length });
  } },
  // MD25 板块/指数/涨停结构同日联动：三方同日，板块均值与涨停率复核。
  MD25: { level: 'full', check(spec, p) {
    const id = 'MD25', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['day', 'sector', 'index', 'limitUp']);
    if (miss.length) return missing(id, level, miss);
    if (!dayOk(p.day) || !isObj(p.sector) || !isObj(p.index) || !isObj(p.limitUp))
      return rejected(id, level, 'day/sector/index/limitUp 参数域异常');
    if (p.sector.day !== p.day || p.index.day !== p.day || p.limitUp.day !== p.day)
      return rejected(id, level, '板块/指数/涨停非同日，禁止联动判定');
    if (!Array.isArray(p.sector.members) || !p.sector.members.length || !fin(p.index.pct) ||
        !nonNegInt(p.limitUp.count) || !posInt(p.limitUp.total) || p.limitUp.count > p.limitUp.total)
      return rejected(id, level, '板块成分/指数涨幅/涨停计数参数域异常');
    const move = sectorMove(p.sector.members, p.minCoverage ?? 0.7);
    if (move.kind === 'missing') return rejected(id, level, `板块覆盖不足：${move.reason}`, move);
    if (fin(p.sector.claimedAvgPct) && !near(p.sector.claimedAvgPct, move.value, 0.01))
      return rejected(id, level, '声称板块均值与复核不符', move);
    const limitUpRatePct = p.limitUp.count / p.limitUp.total * 100;
    if (fin(p.limitUp.claimedRatePct) && !near(p.limitUp.claimedRatePct, limitUpRatePct))
      return rejected(id, level, '声称涨停率与复核不符', { limitUpRatePct });
    const sameDirection = Math.sign(move.value) === Math.sign(p.index.pct) || move.value === 0 || p.index.pct === 0;
    return passed(id, level, { day: p.day, sectorAvgPct: move.value, breadthPct: move.breadth,
      indexPct: p.index.pct, limitUpRatePct, sameDirection });
  } },
  // MD31 四指数身份及同代码冲突隔离：恰四指数、身份唯一，同代码冲突须隔离清单。
  MD31: { level: 'full', check(spec, p) {
    const id = 'MD31', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['indices']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.indices) || p.indices.length !== 4)
      return rejected(id, level, `四指数应为4，实际 ${Array.isArray(p.indices) ? p.indices.length : '非数组'}`);
    const bad = p.indices.filter(x => !code6(x?.code) || !x?.name || !x?.market || x?.kind !== 'index');
    if (bad.length) return rejected(id, level, '指数须 code+name+market+kind=index（个股不得冒充指数）');
    const identities = p.indices.map(x => `${x.market}|${x.code}`);
    if (new Set(identities).size !== 4) return rejected(id, level, '指数身份（市场|代码）重复');
    const byCode = new Map();
    for (const x of p.indices) {
      if (byCode.has(x.code) && byCode.get(x.code) !== x.name &&
          !(Array.isArray(p.isolatedConflicts) && p.isolatedConflicts.includes(x.code)))
        return rejected(id, level, `同代码 ${x.code} 异名冲突未隔离`);
      byCode.set(x.code, x.name);
    }
    return passed(id, level, { indices: identities, isolatedConflicts: p.isolatedConflicts ?? [] });
  } },
  // EV15 公告/政策/新闻/资金按首次可知时点取证：四类齐全、已用证据不得未来可知。
  EV15: { level: 'partial', check(spec, p) {
    const id = 'EV15', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['items', 'decisionAt']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.items) || !p.items.length || !fin(p.decisionAt))
      return rejected(id, level, 'items/decisionAt 参数域异常');
    const kinds = ['announcement', 'policy', 'news', 'fund'];
    const bad = p.items.filter(x => !kinds.includes(x?.kind) || !x?.source ||
      !fin(x?.firstKnownAt) || typeof x?.usedInDecision !== 'boolean');
    if (bad.length)
      return rejected(id, level, '证据须 kind(announcement/policy/news/fund)+source+firstKnownAt+usedInDecision');
    const presentKinds = [...new Set(p.items.map(x => x.kind))];
    const absent = kinds.filter(k => !presentKinds.includes(k));
    if (absent.length) return rejected(id, level, `证据类别缺失：${absent.join('、')}`);
    const futureUsed = p.items.filter(x => x.usedInDecision && x.firstKnownAt > p.decisionAt);
    if (futureUsed.length)
      return rejected(id, level, `已用证据首次可知晚于决策（未来函数）：${futureUsed.map(x => x.kind).join('、')}`);
    const maxLagMs = Math.max(...p.items.filter(x => x.usedInDecision).map(x => p.decisionAt - x.firstKnownAt), 0);
    return passed(id, level, { kinds: presentKinds, items: p.items.length, maxLagMs });
  } },
};

// ================= 模块03 量化选股（12） =================
const MOD03 = {
  RT003: routeSpec('RT003', '/api/auction-resonance', [{ method: 'GET', letter: 'M' }, { method: 'POST', letter: 'E' }]),
  RT019: routeSpec('RT019', '/api/intraday-strong', [{ method: 'GET', letter: 'M' }, { method: 'POST', letter: 'E' }]),
  RT049: routeSpec('RT049', '/api/quant-picks', [{ method: 'GET', letter: 'M' }, { method: 'POST', letter: 'E' }]),
  RT105: routeSpec('RT105', '/api/wash-trend', [{ method: 'GET', letter: 'E' }, { method: 'POST', letter: 'E' }]),
  // MD29 盘中量化先拦过期/无时钟：声称接受清单须恰等于新鲜输入，过期/无时钟/未来不得入选。
  MD29: { level: 'full', check(spec, p) {
    const id = 'MD29', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['inputs', 'now', 'claimedAcceptedCodes']);
    if (miss.length) return missing(id, level, miss);
    const maxAgeMs = p.maxAgeMs ?? FRESH.decisionMs;
    if (!Array.isArray(p.inputs) || !p.inputs.length || !fin(p.now) || !fin(maxAgeMs) || maxAgeMs <= 0 ||
        !Array.isArray(p.claimedAcceptedCodes))
      return rejected(id, level, 'inputs/now/maxAgeMs/claimedAcceptedCodes 参数域异常');
    if (p.inputs.some(x => !code6(x?.code))) return rejected(id, level, '输入代码须六位');
    if (new Set(p.inputs.map(x => x.code)).size !== p.inputs.length) return rejected(id, level, '输入代码重复');
    const classified = p.inputs.map(x => ({
      code: x.code,
      state: !fin(x.quoteAt) ? 'no-clock' : x.quoteAt > p.now ? 'future'
        : p.now - x.quoteAt <= maxAgeMs ? 'fresh' : 'stale',
    }));
    const accepted = classified.filter(x => x.state === 'fresh').map(x => x.code).sort();
    const claimed = [...p.claimedAcceptedCodes].sort();
    if (JSON.stringify(claimed) !== JSON.stringify(accepted))
      return rejected(id, level, '声称接受清单与新鲜判定不符（过期/无时钟不得入选）', { classified, accepted });
    return passed(id, level, { classified, accepted, maxAgeMs });
  } },
  // MD30 排名缓存10分钟同交易段；即时信号/发布前须定向复取15秒内。
  MD30: { level: 'full', check(spec, p) {
    const id = 'MD30', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['cache', 'now', 'segment', 'purpose', 'claimedUsable']);
    if (miss.length) return missing(id, level, miss);
    if (!isObj(p.cache) || !code6(p.cache.code) || !fin(p.cache.quoteAt) || !p.cache.segment ||
        !fin(p.now) || typeof p.claimedUsable !== 'boolean' ||
        !['ranking', 'signal', 'publish'].includes(p.purpose))
      return rejected(id, level, 'cache/now/segment/purpose(ranking/signal/publish) 参数域异常');
    const sameSegment = p.cache.segment === p.segment;
    let usable, ageMs = p.now - p.cache.quoteAt, basis;
    if (p.purpose === 'ranking') {
      const c = cacheGet({ at: p.cache.quoteAt, value: 1, kind: 'native' }, p.now, FRESH.fullMarketMs);
      usable = sameSegment && c.kind !== 'missing';
      basis = 'ranking-10min-same-segment';
    } else {
      if (!fin(p.refetchedAt)) return missing(id, level, ['refetchedAt（即时信号/发布前须定向复取）']);
      ageMs = p.now - p.refetchedAt;
      usable = sameSegment && p.refetchedAt <= p.now && ageMs <= FRESH.decisionMs &&
        p.refetchedAt >= p.cache.quoteAt;
      basis = `${p.purpose}-refetch-15s-same-segment`;
    }
    if (p.claimedUsable !== usable)
      return rejected(id, level, `声称可用=${p.claimedUsable}≠复算 ${usable}（${basis}）`,
        { usable, ageMs, sameSegment, basis });
    return passed(id, level, { usable, ageMs, sameSegment, basis });
  } },
  // SYS08 扫描优先级/排队/并发预算：运行数不超并发，低优先级不得抢占高优先级等待者。
  SYS08: { level: 'full', check(spec, p) {
    const id = 'SYS08', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['tasks', 'concurrencyLimit', 'claimedRunningCount']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.tasks) || !p.tasks.length || !posInt(p.concurrencyLimit))
      return rejected(id, level, 'tasks/concurrencyLimit 参数域异常');
    const bad = p.tasks.filter(t => !t?.id || !fin(t?.priority) || !fin(t?.queuedAt) ||
      !['queued', 'running', 'done'].includes(t?.status) ||
      (t.status === 'running' && (!fin(t.startedAt) || t.startedAt < t.queuedAt)));
    if (bad.length) return rejected(id, level, '任务须 id+priority+queuedAt+status，运行须 startedAt≥queuedAt');
    if (new Set(p.tasks.map(t => t.id)).size !== p.tasks.length) return rejected(id, level, '任务 id 重复');
    const running = p.tasks.filter(t => t.status === 'running');
    if (running.length > p.concurrencyLimit)
      return rejected(id, level, `运行 ${running.length} 超并发预算 ${p.concurrencyLimit}`);
    if (p.claimedRunningCount !== running.length)
      return rejected(id, level, `声称运行数 ${p.claimedRunningCount}≠复核 ${running.length}`);
    const queued = p.tasks.filter(t => t.status === 'queued');
    const preempted = running.filter(r => queued.some(q => q.priority > r.priority && q.queuedAt <= r.startedAt));
    if (preempted.length)
      return rejected(id, level, `低优先级抢占高优先级等待者：${preempted.map(t => t.id).join('、')}`);
    const nextUp = [...queued].sort((a, b) => b.priority - a.priority || a.queuedAt - b.queuedAt)[0]?.id ?? null;
    return passed(id, level, { running: running.length, queued: queued.length, concurrencyLimit: p.concurrencyLimit, nextUp });
  } },
  // SYS37 只读洗盘路径禁止触发扫描或通知。
  SYS37: { level: 'partial', check(spec, p) {
    const id = 'SYS37', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['route', 'method', 'mode', 'triggeredScan', 'triggeredNotify']);
    if (miss.length) return missing(id, level, miss);
    if (p.route !== '/api/wash-trend')
      return rejected(id, level, `只读路径串项：SYS37 须 /api/wash-trend，入参 ${p.route}`);
    if (String(p.method).toUpperCase() !== 'GET' || p.mode !== 'read-only')
      return rejected(id, level, '洗盘只读路径须 GET + read-only');
    if (typeof p.triggeredScan !== 'boolean' || typeof p.triggeredNotify !== 'boolean')
      return rejected(id, level, 'triggeredScan/triggeredNotify 须布尔');
    if (p.triggeredScan || p.triggeredNotify)
      return rejected(id, level, '只读洗盘触发了扫描/通知，禁止');
    const pool = p.pool !== undefined ? poolState(p.pool) : null;
    return passed(id, level, { route: p.route, readOnly: true, poolState: pool?.state ?? null });
  } },
  // SYS42 统一命中库跨日游标与跨快照拒绝：批次须与游标同日同快照，偏移单调。
  SYS42: { level: 'full', check(spec, p) {
    const id = 'SYS42', level = 'full';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['cursor', 'batch', 'claimedAccepted']);
    if (miss.length) return missing(id, level, miss);
    const c = p.cursor, b = p.batch;
    if (!isObj(c) || !isObj(b) || !dayOk(c.day) || !c.snapshotId || !nonNegInt(c.offset) ||
        !dayOk(b.day) || !b.snapshotId || !Array.isArray(b.rows) || typeof p.claimedAccepted !== 'boolean')
      return rejected(id, level, 'cursor/batch 须 day+snapshotId(+offset/rows)');
    if (c.prevOffset !== undefined && (!nonNegInt(c.prevOffset) || c.offset < c.prevOffset))
      return rejected(id, level, '游标偏移回退');
    const rowBad = b.rows.filter(r => !code6(r?.code) || r?.day !== b.day);
    if (rowBad.length) return rejected(id, level, '批次行数据日与批次日不一致');
    const accepted = c.day === b.day && c.snapshotId === b.snapshotId;
    if (p.claimedAccepted !== accepted)
      return rejected(id, level, `声称接受=${p.claimedAccepted}≠复算 ${accepted}（跨日/跨快照须拒绝）`,
        { accepted, cursorDay: c.day, batchDay: b.day });
    return passed(id, level, { accepted, day: b.day, snapshotId: b.snapshotId, offset: c.offset, rows: b.rows.length });
  } },
  // EV04 全策略清单独立重算：声称清单与独立重算逐策略比对，遗漏/多列/抽核排除原因。
  EV04: { level: 'partial', check(spec, p) {
    const id = 'EV04', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['universe', 'strategies', 'claimedComplete']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.universe) || !p.universe.length || p.universe.some(c => !code6(c)) ||
        new Set(p.universe).size !== p.universe.length || typeof p.claimedComplete !== 'boolean')
      return rejected(id, level, 'universe 须六位代码无重复');
    if (!Array.isArray(p.strategies) || !p.strategies.length) return rejected(id, level, 'strategies 须非空');
    const universe = new Set(p.universe);
    const diffs = [];
    for (const s of p.strategies) {
      if (!s?.id || !Array.isArray(s.claimedCodes) || !Array.isArray(s.independentCodes))
        return rejected(id, level, '策略须 id+claimedCodes+independentCodes');
      const claimed = new Set(s.claimedCodes), independent = new Set(s.independentCodes);
      if ([...claimed, ...independent].some(c => !universe.has(c)))
        return rejected(id, level, `策略 ${s.id} 清单含样本外代码（串样本）`);
      const omitted = [...independent].filter(c => !claimed.has(c));
      const extra = [...claimed].filter(c => !independent.has(c));
      if (omitted.length || extra.length) diffs.push({ id: s.id, omitted, extra });
      if (s.sampledExclusions !== undefined) {
        if (!Array.isArray(s.sampledExclusions) ||
            s.sampledExclusions.some(x => !universe.has(x?.code) || !x?.reason || claimed.has(x.code)))
          return rejected(id, level, `策略 ${s.id} 抽核排除须样本内代码+原因且不在清单内`);
      }
    }
    if (new Set(p.strategies.map(s => s.id)).size !== p.strategies.length) return rejected(id, level, '策略 id 重复');
    const complete = diffs.length === 0;
    if (p.claimedComplete !== complete)
      return rejected(id, level, `声称完整=${p.claimedComplete}，独立重算差异 ${diffs.length} 个策略`, { diffs });
    if (!complete) return rejected(id, level, '清单存在遗漏/多列，未收口', { diffs });
    return passed(id, level, { strategies: p.strategies.length, universe: p.universe.length, complete: true });
  } },
  // FLOW01 市场分析→全市场扫描：同一样本全链标识、阶段时序、名册规模。
  FLOW01: { level: 'partial', check(spec, p) {
    const id = 'FLOW01', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['sampleId', 'chain', 'rosterCount']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.chain) || !posInt(p.rosterCount)) return rejected(id, level, 'chain/rosterCount 参数域异常');
    const stages = ['market-analysis', 'full-scan'];
    const byStage = new Map(p.chain.map(x => [x?.stage, x]));
    const bad = stages.filter(st => byStage.get(st)?.sampleId !== p.sampleId || !fin(byStage.get(st)?.at));
    if (bad.length) return rejected(id, level, `全链标识/时点不一致阶段：${bad.join('、')}`);
    if (byStage.get('full-scan').at < byStage.get('market-analysis').at)
      return rejected(id, level, '扫描早于市场分析，时序倒置');
    if (p.chain.some(x => !stages.includes(x?.stage)))
      return rejected(id, level, '链中混入其他流程阶段（串链）');
    return passed(id, level, { sampleId: p.sampleId, stages, rosterCount: p.rosterCount,
      lagMs: byStage.get('full-scan').at - byStage.get('market-analysis').at });
  } },
  // FLOW03 判断→入池：同一样本同股，判断命中才可入池。
  FLOW03: { level: 'partial', check(spec, p) {
    const id = 'FLOW03', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['sampleId', 'code', 'chain']);
    if (miss.length) return missing(id, level, miss);
    if (!code6(p.code) || !Array.isArray(p.chain)) return rejected(id, level, 'code/chain 参数域异常');
    const stages = ['judgment', 'pool-entry'];
    const byStage = new Map(p.chain.map(x => [x?.stage, x]));
    const bad = stages.filter(st => byStage.get(st)?.sampleId !== p.sampleId ||
      byStage.get(st)?.code !== p.code || !fin(byStage.get(st)?.at));
    if (bad.length) return rejected(id, level, `全链标识/代码不一致阶段：${bad.join('、')}（串股/串样本拒绝）`);
    if (p.chain.some(x => !stages.includes(x?.stage)))
      return rejected(id, level, '链中混入其他流程阶段（串链）');
    const judgment = byStage.get('judgment'), entry = byStage.get('pool-entry');
    if (typeof judgment.hit !== 'boolean') return rejected(id, level, '判断阶段须 hit 布尔');
    if (entry.at < judgment.at) return rejected(id, level, '入池早于判断，时序倒置');
    if (!judgment.hit) return rejected(id, level, '判断未命中却入池');
    const pool = entry.pool !== undefined ? poolState(entry.pool) : null;
    if (pool && pool.state === 'locked') return rejected(id, level, '目标池锁定，入池不成立');
    return passed(id, level, { sampleId: p.sampleId, code: p.code, stages, poolState: pool?.state ?? null });
  } },
};

// ================= 模块02 异动（4） =================
// A sampled path can establish observation order, not the exact instant
// of a trade or a change of signal. Never derive signal state from prices.
function observedPoint(x, day, cutoff, code) {
  return isObj(x) && Number.isSafeInteger(x.at) && x.at <= cutoff &&
    shanghaiTradeDay(x.at) === day && ['morning','afternoon'].includes(sessionOf(x.at)) &&
    (x.knownAt == null || Number.isSafeInteger(x.knownAt) && x.knownAt >= x.at && x.knownAt <= cutoff) &&
    (x.code === undefined || x.code === code) && !x.suspended && !x.sourceConflict &&
    !payloadRejection(x) && !simulatedMarker(x) && fin(x.price) && x.price > 0;
}
const MOD02 = {
  // 盘中突然跳水研究：指数/板块/个股三层涨速复算，跳水层声称复核。
  '15.a': { level: 'partial', check(spec, p) {
    const id = '15.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'intraday-plunge');
    if (g) return g;
    const miss = need(p, ['series', 'windowMs', 'now', 'dropThresholdPct', 'claimedDownScopes']);
    if (miss.length) return missing(id, level, miss);
    if (!Array.isArray(p.series) || !fin(p.windowMs) || p.windowMs <= 0 || !fin(p.now) ||
        !fin(p.dropThresholdPct) || p.dropThresholdPct <= 0 || !Array.isArray(p.claimedDownScopes))
      return rejected(id, level, 'series/windowMs/now/阈值参数域异常');
    const scopes = ['index', 'sector', 'stock'];
    const byScope = new Map(p.series.map(s => [s?.scope, s]));
    if (p.series.length !== scopes.length || scopes.some(sc => !byScope.has(sc)) || p.series.some(s => !scopes.includes(s?.scope)))
      return rejected(id, level, 'series 须恰含 index/sector/stock 三层');
    const tradeDay = shanghaiTradeDay(p.now);
    if (!Number.isSafeInteger(p.now) || p.now > p.decisionAt || (p.day != null && p.day !== tradeDay))
      return rejected(id, level, '观察时点超过决策或不在所选交易日');
    const speeds = {};
    let fromAt, toAt;
    for (const sc of scopes) {
      const s = byScope.get(sc);
      if (sc === 'stock' && !code6(s.code)) return rejected(id, level, '个股层须六位 code');
      if (!Array.isArray(s.points) || s.points.length < 2 ||
          s.points.some((x,i) => !observedPoint(x,tradeDay,p.now,s.code) || (i && x.at <= s.points[i-1].at)))
        return rejected(id,level,'分时序列标的、时点或原值无效');
      const points = s.points.filter(x => p.now-x.at <= p.windowMs);
      const start = points[0]?.at, end = points.at(-1)?.at;
      if (points.length < 2 || sessionOf(start) !== sessionOf(end) ||
          (fromAt !== undefined && (fromAt !== start || toAt !== end)))
        return rejected(id,level,'三层涨速实际观察窗口不一致或跨休市');
      fromAt=start; toAt=end;
      const r = calcSpeed(points, p.windowMs, p.now);
      if (r.kind === 'missing') return rejected(id, level, `${sc} 涨速不可算：${r.reason}`, { scope: sc });
      if (fin(s.claimedSpeedPct) && !near(s.claimedSpeedPct, r.value, 0.01))
        return rejected(id, level, `${sc} 声称涨速与复核不符`, { scope: sc, speedPct: r.value });
      speeds[sc] = r.value;
    }
    const downScopes = scopes.filter(sc => speeds[sc] <= -p.dropThresholdPct).sort();
    if (JSON.stringify([...p.claimedDownScopes].sort()) !== JSON.stringify(downScopes))
      return rejected(id, level, '声称跳水层与复核不符', { speeds, downScopes });
    return studyPass(id, level, { speeds, downScopes, fromAt, toAt, plunge:downScopes.length===3 }, [{ name: 'speed-recompute', ok: true }]);
  } },
  // 跳水响应延迟验证：事件→识别→数据更新→策略响应→通知各段延迟与预算复核。
  '15.b': { level: 'partial', check(spec, p) {
    const id = '15.b', level = 'partial';
    const g = guard(id, level, spec, p); if (g) return g;
    const miss = need(p, ['timeline', 'budgetsMs', 'claimedWithinBudget']);
    if (miss.length) return missing(id, level, miss);
    const t = p.timeline, b = p.budgetsMs;
    const points = ['eventAt', 'detectedAt', 'dataUpdatedAt', 'strategyRespondedAt', 'notifiedAt'];
    if (!isObj(t) || points.some(k => !fin(t[k])) || !isObj(b) ||
        ['detect', 'data', 'strategy', 'notify'].some(k => !fin(b[k]) || b[k] <= 0) ||
        typeof p.claimedWithinBudget !== 'boolean')
      return rejected(id, level, 'timeline 五时点/budgetsMs 四预算参数域异常');
    for (let i = 1; i < points.length; i++)
      if (t[points[i]] < t[points[i - 1]])
        return rejected(id, level, `时序倒置：${points[i]} 早于 ${points[i - 1]}`);
    const latenciesMs = {
      detect: t.detectedAt - t.eventAt,
      data: t.dataUpdatedAt - t.detectedAt,
      strategy: t.strategyRespondedAt - t.dataUpdatedAt,
      notify: t.notifiedAt - t.strategyRespondedAt,
      total: t.notifiedAt - t.eventAt,
    };
    if (isObj(p.claimedLatenciesMs))
      for (const k of Object.keys(latenciesMs))
        if (fin(p.claimedLatenciesMs[k]) && p.claimedLatenciesMs[k] !== latenciesMs[k])
          return rejected(id, level, `声称 ${k} 延迟与复核不符`, { latenciesMs });
    const breaches = Object.keys(b).filter(k => latenciesMs[k] > b[k]);
    const withinBudget = breaches.length === 0;
    if (p.claimedWithinBudget !== withinBudget)
      return rejected(id, level, `声称预算内=${p.claimedWithinBudget}，实际超限：${breaches.join('、') || '无'}`,
        { latenciesMs, breaches });
    return passed(id, level, { latenciesMs, breaches, withinBudget });
  } },
  // 天地板与地天板：日内路径触板顺序复算极端反转类型，声称类型比对。
  '18.a': { level: 'partial', check(spec, p) {
    const id = '18.a', level = 'partial';
    const g = guard(id, level, spec, p) || studyGate(id, level, p, 'limit-reversal');
    if (g) return g;
    const miss = need(p, ['code', 'day', 'limitUpPrice', 'limitDownPrice', 'path', 'claimedType']);
    if (miss.length) return missing(id, level, miss);
    if (!code6(p.code) || !dayOk(p.day) || !fin(p.limitUpPrice) || !fin(p.limitDownPrice) ||
        p.limitUpPrice <= p.limitDownPrice || p.limitDownPrice <= 0)
      return rejected(id, level, 'code/day/涨跌停价参数域异常');
    if (!Array.isArray(p.path) || p.path.length < 2) return rejected(id, level, 'path 须至少两点');
    const bad = p.path.filter(x => !observedPoint(x,p.day,p.decisionAt,p.code) ||
      x.price < p.limitDownPrice || x.price > p.limitUpPrice);
    if (bad.length) return rejected(id, level, '路径点须 at+price(涨跌停区间内)且同股');
    for (let i = 1; i < p.path.length; i++)
      if (p.path[i].at <= p.path[i - 1].at) return rejected(id, level, '路径时点须严格递增');
    const firstUp = p.path.findIndex(x => x.price === p.limitUpPrice);
    const firstDown = p.path.findIndex(x => x.price === p.limitDownPrice);
    let type = 'none';
    if (firstUp >= 0 && firstDown > firstUp) type = 'sky-to-floor';
    else if (firstDown >= 0 && firstUp > firstDown) type = 'floor-to-sky';
    if (!['sky-to-floor', 'floor-to-sky', 'none'].includes(p.claimedType))
      return rejected(id, level, `claimedType 不在天地板/地天板/无 内：${p.claimedType}`);
    if (p.claimedType !== type)
      return rejected(id, level, `声称类型 ${p.claimedType}≠路径复算 ${type}`, { type, firstUp, firstDown });
    const ui = p.ui !== undefined ? uiState(p.ui) : null;
    const first = type==='none' ? -1 : Math.min(firstUp,firstDown);
    const departure = first<0 ? -1 : p.path.findIndex((x,i)=>i>first && x.price!==p.path[first].price);
    const pair = first>=0 && p.radarRow?.code===p.code && p.radarRow.observedAt<=p.decisionAt
      ? recordedInvalidation(p.radarRow,p.day,p.decisionAt,p.path[first].at) : null;
    const transition = pair && pair.toQuoteAt<=p.path[Math.max(firstUp,firstDown)].at &&
      p.path.some(x=>x.at===pair.fromQuoteAt && x.price===pair.fromPrice) &&
      p.path.some(x=>x.at===pair.toQuoteAt && x.price===pair.toPrice) ? pair : null;
    return studyPass(id, level, { code:p.code, day:p.day, type, firstUp, firstDown, uiState:ui,
      firstUpAt:p.path[firstUp]?.at??null, firstDownAt:p.path[firstDown]?.at??null,
      firstObservedAwayAt:p.path[departure]?.at??null, signalFlip:transition?true:null, transition },
      [{ name: 'limit-path-recompute', ok: true }]);
  } },
  RT016: routeSpec('RT016', '/api/fast-stock-moves/watch', [{ method: 'GET', letter: 'E' }, { method: 'POST', letter: 'E' }]),
};

export const MOD060302_SPECS = { ...MOD06, ...MOD03, ...MOD02 };
