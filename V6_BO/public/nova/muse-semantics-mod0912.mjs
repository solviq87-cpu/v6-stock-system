// C329 模块09（复盘学习 61 条）+ 模块12（验收交付 27 条）逐项业务语义。
// 口径与 muse-wiring-semantics.mjs 一致：
//   state: executed=判定程序跑完且通过；partial=入参/证据/复核通过但真实研究、
//     后端执行、实发或正式验收未验；missing=必需入参缺失；rejected=违反参数域/
//     计算复核不符/串项。每条结果 acceptance 恒为 not-formally-accepted，
//     不得冒充正式验收（正式签收归主工程）。
//   level: full=纯判定可由入参完全决定（分布/可靠性/时间切分/去重算术）；
//     partial=结构/证据/复核可判，外部真伪或后端执行未验。本文件无 generic。
// 每条有自己的参数域、计算复核与串项拒绝：研究类须带本条 sample.kind 标识、
// 动作类须带本条 action 标识、路由类按本条 route+method 核权限矩阵、
// 其余逐条字段与复核公式各不相同；同载荷喂兄弟编号不得同输出通过。
//
// 集成方式（供主工程/语义层维护者，本文件不改其他文件）：
//   import { MOD0912_SPECS } from './muse-semantics-mod0912.mjs';
//   在 muse-wiring-semantics.mjs 的 semanticSpecFor(binding) 中，于
//   HIGH_RISK_MODULES 判断之前（或把 '09'/'12' 加入高风险集合后）加：
//     const s0912 = MOD0912_SPECS[binding.id];
//     if (s0912 && (binding.module === '09' || binding.module === '12'))
//       return { id: binding.id, module: binding.module, title: binding.title,
//                kind: 'mod0912', level: s0912.level, passState: s0912.passState };
//   在 semanticHandlerFor 的 switch 中加：
//     case 'mod0912': return MOD0912_SPECS[spec.id].check(spec, p,
//       { result, missing, rejected, passed });
//   helpers 可省略（本文件内置同形状实现）；传入时须为
//   result(spec,state,reason,computed,checks)/missing(spec,fields)/
//   rejected(spec,reason,computed,checks)/passed(spec,computed,checks)。
//   集成后 semanticDistribution329 中 09/12 的 generic 应清零（full/partial）。
import * as T4 from './takeover-04.mjs';
import * as T5 from './takeover-05.mjs';
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const hash64 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const intGE = (v, n) => Number.isSafeInteger(v) && v >= n;
const near = (a, b, tol = 0.11) => fin(a) && fin(b) && Math.abs(a - b) <= tol;
const uniq = a => new Set(a).size === a.length;

// 内置 helpers（与 muse-wiring-semantics.mjs 同形状）；外部传入则用外部的。
function defaultHelpers() {
  const result = (spec, state, reason, computed = null, checks = []) => ({
    ok: state === 'executed', state, level: spec.level, kind: spec.kind || 'mod0912',
    reason, computed: stripSensitive(computed), checks,
    acceptance: 'not-formally-accepted',
  });
  return {
    result,
    missing: (spec, fields) => result(spec, 'missing', `必需入参缺失：${fields.join('、')}`, { missingFields: fields }),
    rejected: (spec, reason, computed = null, checks = []) => result(spec, 'rejected', reason, computed, checks),
    passed: (spec, computed, checks = []) =>
      result(spec, spec.passState || 'executed', spec.passReason || '语义校验通过', computed, checks),
  };
}
export const MOD0912_HELPERS = defaultHelpers();

// 每条独立闭包：编号串项先行拒绝，异常转 rejected 不假成功。
function makeSpec(id, module, title, level, passState, fn) {
  const spec = { id, module, title, level, passState, kind: 'mod0912' };
  spec.check = (inSpec, payload, helpers) => {
    const h = helpers && helpers.result ? helpers : MOD0912_HELPERS;
    const s = { ...spec, ...(isObj(inSpec) ? inSpec : {}), id, level, passState, kind: 'mod0912' };
    const p = isObj(payload) ? payload : {};
    if (inSpec && inSpec.id !== undefined && inSpec.id !== id)
      return h.rejected(s, `编号串项：本条 ${id}，规格 ${inSpec.id}`);
    if (p.itemId !== undefined && p.itemId !== id)
      return h.rejected(s, `编号串项：本条 ${id}，入参 ${p.itemId}`);
    try { return fn(s, p, h); }
    catch (e) { return h.rejected(s, `语义校验异常：${String(e?.message || e)}`); }
  };
  return spec;
}
const S = (id, title, level, passState, fn) => makeSpec(id, '09', title, level, passState, fn);
const A = (id, title, level, passState, fn) => makeSpec(id, '12', title, level, passState, fn);

// ---- 研究类骨架：本条 kind 标识 + 分母/分子/来源/首次可知≤决策 + 率复核，
// 再叠加每条自己的 extra 字段与 verify 复核（返回值：null 通过 / 字符串拒绝原因 /
// {missing:[...]}）。研究本身未重跑，故 passState=partial。
function study(id, title, kind, extra, verify, compute) {
  return S(id, title, 'partial', 'partial', (s, p, h) => {
    const sm = p.sample ?? p.evidence;
    if (!isObj(sm)) return h.missing(s, [`sample{kind:'${kind}',denominator,numerator,source,firstKnownAt,decisionAt,...}`]);
    if (sm.kind === undefined) return h.missing(s, [`sample.kind（须为 ${kind}，无标识不分发）`]);
    if (sm.kind !== kind) return h.rejected(s, `研究类别串项：本条 ${kind}，入参 ${sm.kind}`);
    const need = ['denominator', 'numerator', 'source', 'firstKnownAt', 'decisionAt', ...extra];
    const miss = need.filter(k => sm[k] === undefined || sm[k] === null || sm[k] === '');
    if (miss.length) return h.missing(s, miss.map(k => `sample.${k}`));
    if (!intGE(sm.denominator, 1)) return h.rejected(s, '分母须为正整数（完整分母，不许只报命中数）');
    if (!intGE(sm.numerator, 0) || sm.numerator > sm.denominator)
      return h.rejected(s, '分子须在 0–分母之间');
    if (!fin(sm.firstKnownAt) || !fin(sm.decisionAt)) return h.rejected(s, '首次可知/决策时点须为 epoch ms');
    if (sm.firstKnownAt > sm.decisionAt) return h.rejected(s, '首次可知晚于决策时点：未来函数');
    const ratePct = sm.numerator / sm.denominator * 100;
    if (fin(sm.claimedRatePct) && !near(sm.claimedRatePct, ratePct))
      return h.rejected(s, `声称率 ${sm.claimedRatePct}% 与复核 ${ratePct.toFixed(2)}% 不符`, { ratePct });
    const v = verify(sm);
    if (v && v.missing) return h.missing(s, v.missing);
    if (typeof v === 'string') return h.rejected(s, v, { ratePct });
    return h.passed(s, { kind, denominator: sm.denominator, numerator: sm.numerator, ratePct, ...compute(sm, ratePct) },
      [{ name: 'rate-recompute', ok: true }, { name: 'no-lookahead', ok: true }, { name: `${kind}-verify`, ok: true }]);
  });
}
const deltaCheck = (sm, withKey, baseKey) => {
  if (!fin(sm[withKey]) || !fin(sm[baseKey])) return `${withKey}/${baseKey} 须为有限数`;
  const delta = sm[withKey] - sm[baseKey];
  if (fin(sm.claimedDeltaPct) && !near(sm.claimedDeltaPct, delta))
    return `声称增量 ${sm.claimedDeltaPct} 与复核 ${delta.toFixed(2)} 不符`;
  return null;
};

// ---- 动作类骨架：本条 action 标识 + edit 角色 + 本条参数域；只验计划=partial，
// 回读与计划关键字段一致才 executed（后端真实执行未验，level=partial）。
function action(id, title, act, route, domain, readbackKeys) {
  return S(id, title, 'partial', 'partial', (s, p, h) => {
    if (p.action === undefined) return h.missing(s, [`action（须为 ${act}，无标识不分发）`]);
    if (p.action !== act) return h.rejected(s, `动作串项：本条 ${act}，入参 ${p.action}`);
    if (normalizeRole(p.role) !== 'edit') return h.rejected(s, `写动作须 edit 角色，实际 ${p.role ?? '未标'}`);
    const err = domain(p);
    if (err && err.missing) return h.missing(s, err.missing);
    if (err) return h.rejected(s, err);
    if (isObj(p.readback)) {
      const bad = readbackKeys.filter(k => p[k] !== undefined && p.readback[k] !== undefined && p[k] !== p.readback[k]);
      if (bad.length) return h.rejected(s, `回读不一致：${bad.join('、')}`);
      if (readbackKeys.some(k => p[k] !== undefined && p.readback[k] === p[k]))
        return h.result(s, 'executed', '计划与回读一致（后端真伪仍未验，不冒充正式验收）',
          { action: act, route, readbackVerified: true });
    }
    return h.passed(s, { action: act, route, frontendWhitelisted: permissionFor('edit', 'POST', route).allow });
  });
}
const missIf = (p, keys) => {
  const m = keys.filter(k => p[k] === undefined || p[k] === null || p[k] === '');
  return m.length ? { missing: m } : null;
};
const rangeErr = p => (!dayOk(p.from) || !dayOk(p.to) ? 'from/to 须为合法日期' :
  p.from > p.to ? 'from 不得晚于 to（借未来区间冒充历史）' : null);

// ---- 路由权限类：按本条 route + 期望字母核前端守卫矩阵（同语义层 routeCheck 口径）。
function route(id, routePath, pairs) {
  const title = `${routePath} 路由权限及异常边界 ${pairs.map(x => `${x.method} ${x.letter}`).join('、')}`;
  return S(id, title, 'partial', 'executed', (s, p, h) => {
    if (p.role === undefined && p.audit !== true)
      return h.missing(s, ['role（或 audit=true 做权限矩阵审计）']);
    const matrix = pairs.map(({ method, letter }) => ({
      method, letter, route: routePath,
      view: permissionFor('view', method, routePath).allow,
      edit: permissionFor('edit', method, routePath).allow,
      unknown: permissionFor('unknown', method, routePath).allow,
    }));
    const leaks = matrix.filter(m => (m.letter === 'E' || m.letter === 'T') && m.view);
    if (leaks.length) return h.rejected(s, `查看角色越权可达编辑路由：${routePath}`, { matrix });
    if (matrix.some(m => m.unknown)) return h.rejected(s, '未知角色可达：默认拒绝失效', { matrix });
    if (p.role !== undefined || p.method !== undefined) {
      const method = String(p.method || pairs[0].method).toUpperCase();
      const pair = pairs.find(x => x.method === method);
      if (!pair) return h.rejected(s, `方法串项：${method} 不在该条 ${pairs.map(x => x.method).join('/')}`, { matrix });
      if (normalizeRole(p.role) !== 'edit')
        return h.rejected(s, `角色 ${p.role ?? '未标'} 无权 ${method} ${routePath}（期望 ${pair.letter}）`, { matrix });
    }
    const blocked = matrix.filter(m => !m.edit);
    if (blocked.length)
      return h.result(s, 'partial', '后端期望权限已核，但该路由未入前端白名单（预览禁写/未接线），后端权限未验', { matrix });
    return h.passed(s, { matrix });
  });
}
const E = method => ({ method, letter: 'E' });

// batch70 STATE01–08：自报 trace 只证明结构自洽，不证明真实故障注入——
// 正例上限 partial（标注 selfReported/injectionVerified=false），不得
// executed 冒充真实注入。trace 须非空、≥2 个互不重复阶段、覆盖首阶段
// （注入点）到末阶段且每阶段状态在本态允许集内；trace=[]/单阶段/阶段
// 重复/首阶段未传播一律拒绝（旧 slice(1) 空真与首阶段不核已堵）。
function traceErr(p, firstState, allowedStates) {
  if (!Array.isArray(p.trace) || p.trace.length < 2)
    return 'trace 须为 ≥2 阶段数组（空/单阶段不覆盖全链，fail-closed）';
  const stages = p.trace.map(x => x?.stage);
  if (stages.some(st => typeof st !== 'string' || !st.trim()))
    return 'trace 每阶段须带非空 stage 标识';
  if (!uniq(stages)) return 'trace 阶段重复，未覆盖全阶段（重复阶段冒充全链）';
  if (p.trace[0].state !== firstState)
    return `trace 首阶段（注入点）状态须为 ${firstState}，实际 ${p.trace[0].state}`;
  const bad = p.trace.filter(x => !allowedStates.includes(x.state));
  if (bad.length)
    return `异常未向全阶段传播/隔离：${bad.map(x => `${x.stage}:${x.state}`).join('、')}`;
  return null;
}
const statePartial = (h, s, computed) => h.result(s, 'partial',
  '自报 trace 结构校验通过（真实故障注入未验，不冒充 executed/正式验收）',
  { ...computed, selfReported: true, injectionVerified: false });

// #168 原编号只读索引。由 4686ba0b54ed1e9e7a1647b6db1a4599064b8ec1 的
// docs/validation/fayo-168-20261217/items.csv 取“编号”列按字符排序生成。
// 两份输入可以同时被替换，因此不能仅做输入间对账。此处不复制任何签收状态。
const originalIds = new Set(`
01.a 01.b 01.c 01.d 01.e 01.f 01.g 01.h 01.i 01.j 01.k 01.l 01.m 01.n 01.o 01.p 02.a 02.b 02.c 02.d 02.e 02.f
02.g 02.h 03.a 03.b 03.c 03.d 03.e 03.f 03.g 03.h 03.i 03.j 03.k 03.l 03.m 04.a 04.b 04.c 05.a 05.b 05.c 05.d
05.e 05.f 05.g 05.h 05.i 05.j 05.k 06.a 06.b 06.c 06.d 06.e 06.f 06.g 06.h 06.i 06.j 06.k 06.l 07.a 07.b 07.c
07.d 07.e 08.a 08.b 08.c 08.d 08.e 08.f 08.g 09.a 09.b 09.c 09.d 09.e 09.f 09.g 09.h 09.i 09.j 09.k 09.l 09.m
09.n 09.o 09.p 09.q 09.r 09.s 10.a 10.b 11.a 11.b 12.a 12.b 12.c 13.a 13.b 14.a 14.b 15.a 15.b 16.a 16.b 17.a
18.a 18.b 19.a 20.a 21.a 21.b 22.a 22.b 23.a 23.b 23.c 24.a 24.b 24.c 24.d 24.e 24.f 24.g 24.h 24.i 24.j 24.k
24.l 25.a 25.b 26.a 26.b 27.a 27.b 28.a 28.b 29.a 29.b 30.a 30.b 30.c 30.d 30.e 30.f 30.g 30.h 31.a 31.b 31.c
31.d 31.e 32.a 32.b 32.c 32.d 32.e 32.f 32.g 32.h 32.i 32.j 33.a 33.b 33.c 33.d 34.a 34.b 34.c 34.d 35.a 35.b
35.c 35.d 35.e 35.f 35.g 36.a 36.b 36.c 36.d 36.e 36.f 36.g 36.h 36.i 37.a 37.b 37.c 37.d 37.e 37.f 38.a 38.b
38.c 38.d 38.e 39.a 39.b 39.c 39.d 39.e 39.f 40.a 40.b 41.a 41.b 41.c 41.d 41.e 41.f 41.g 42.a 42.b 43.a 43.b
43.c 43.d 43.e 43.f 43.g 44.a 44.b 44.c 44.d 44.e 44.f 44.g 45.a 45.b 46.a 46.b 46.c 46.d 46.e 47.a 47.b 47.c
47.d 47.e 47.f 47.g 47.h 48.a 48.b 48.c 48.d 48.e 48.f 49.a 49.b 49.c 49.d 49.e 49.f 49.g 49.h 49.i 50.a 50.b
50.c 50.d 50.e 50.f 51.a 51.b 51.c 51.d 51.e 51.f 51.g 51.h 51.i 51.j 51.k 52.a 52.b 52.c 52.d 52.e 52.f 53.a
53.b 53.c 53.d 53.e 54.a 54.b 55.a 55.b 55.c 55.d 55.e 55.f 55.g 56.a 56.b 56.c 56.d 56.e 56.f 57.a 57.b 57.c
57.d 57.e 57.f 57.g 58.a 58.b 59.a 59.b 59.c 59.d 59.e 59.f 60.a 60.b 60.c 61.a 61.b 61.c 61.d 61.e 61.f 62.a
62.b 62.c 62.d 62.e 62.f 62.g 63.a 63.b 63.c 63.d 63.e 63.f 63.g 64.a 64.b 64.c 64.d 64.e 64.f 64.g 65.a 65.b
65.c 65.d 65.e 66.a 66.b 66.c 66.d 66.e 66.f 66.g 67.a 67.b 67.c 67.d 67.e 67.f 67.g 68.a 68.b 68.c 68.d 68.e
68.f 68.g 69.a 69.b 69.c 69.d 69.e 69.f 69.g 69.h 69.i 70.a 70.b 70.c 71.a 71.b 71.c 71.d 71.e 72.a 72.b 72.c
72.d 72.e 72.f 73.a 73.b 74.a 74.b 74.c 74.d 74.e 75.a 75.b 75.c 75.d 75.e 75.f 76.a 76.b 76.c 76.d 76.e 76.f
76.g 76.h 76.i 76.j 77.a 77.b 77.c 77.d 78.a 78.b 78.c 78.d 78.e 78.f 78.g 78.h 79.a 79.b 80.a 80.b 80.c 80.d
80.e 80.f 80.g 80.h 80.i 80.j 80.k 80.l 80.m 80.n 80.o 80.p ACT01 ACT02 ACT03 ACT04 ACT05 ACT06 ACT07 ACT08
ACT09 ACT10 ACT11 ACT12 ACT13 ACT14 ACT15 ACT16 ACT17 C01 C02 C03 C04 C05 C06 C07 C08 C09 C10 C11 C12 C13 C14
C15 C16 C17 C18 C19 C20 C21 C22 C23 C24 C25 C26 C27 C28 C29 C30 C31 C32 C33 C34 C35 C36 C37 C38 C39 C40 EV01
EV02 EV03 EV04 EV05 EV06 EV07 EV08 EV09 EV10 EV11 EV12 EV13 EV14 EV15 FD001 FD002 FD003 FD004 FD005 FD006
FD007 FD008 FD009 FD010 FD011 FD012 FD013 FD014 FD015 FD016 FD017 FD018 FD019 FD020 FD021 FD022 FD023 FD024
FD025 FD026 FD027 FD028 FD029 FD030 FD031 FD032 FD033 FD034 FD035 FD036 FD037 FD038 FD039 FD040 FD041 FD042
FD043 FD044 FD045 FD046 FD047 FD048 FD049 FD050 FD051 FD052 FD053 FD054 FD055 FD056 FD057 FD058 FD059 FD060
FD061 FD062 FD063 FD064 FD065 FD066 FD067 FD068 FD069 FD070 FD071 FD072 FD073 FD074 FD075 FD076 FD077 FD078
FD079 FD080 FD081 FD082 FD083 FD084 FD085 FD086 FD087 FD088 FD089 FD090 FD091 FD092 FD093 FD094 FD095 FD096
FD097 FD098 FD099 FD100 FD101 FD102 FD103 FD104 FD105 FD106 FD107 FD108 FD109 FD110 FD111 FD112 FD113 FD114
FD115 FD116 FD117 FD118 FD119 FD120 FD121 FD122 FD123 FD124 FD125 FD126 FD127 FD128 FD129 FD130 FD131 FD132
FD133 FD134 FD135 FD136 FD137 FD138 FD139 FD140 FD141 FD142 FD143 FD144 FD145 FD146 FD147 FD148 FD149 FD150
FD151 FD152 FD153 FD154 FD155 FD156 FD157 FD158 FD159 FD160 FD161 FD162 FD163 FD164 FD165 FD166 FD167 FD168
FD169 FD170 FD171 FD172 FD173 FD174 FD175 FD176 FD177 FD178 FD179 FD180 FD181 FD182 FD183 FD184 FD185 FD186
FD187 FD188 FD189 FD190 FD191 FD192 FD193 FD194 FD195 FD196 FD197 FD198 FD199 FD200 FD201 FD202 FD203 FD204
FD205 FD206 FD207 FD208 FD209 FD210 FD211 FD212 FD213 FD214 FD215 FD216 FD217 FD218 FD219 FD220 FD221 FD222
FD223 FD224 FD225 FD226 FD227 FD228 FD229 FD230 FD231 FD232 FD233 FD234 FD235 FD236 FD237 FD238 FD239 FD240
FD241 FD242 FD243 FD244 FD245 FD246 FD247 FD248 FD249 FD250 FD251 FD252 FD253 FD254 FD255 FD256 FD257 FD258
FD259 FD260 FD261 FD262 FD263 FD264 FD265 FD266 FD267 FD268 FLOW01 FLOW02 FLOW03 FLOW04 FLOW05 FLOW06 FLOW07
FLOW08 FLOW09 FLOW10 FN001 FN002 FN003 FN004 FN005 FN006 FN007 FN008 FN009 FN010 FN011 FN012 FN013 FN014 FN015
FN016 FN017 FN018 FN019 FN020 FN021 FN022 FN023 FN024 FN025 FN026 FN027 FN028 FN029 FN030 FN031 FN032 FN033
FN034 FN035 FN036 FN037 FN038 FN039 FN040 FN041 FN042 FN043 FN044 FN045 FN046 FN047 FN048 FN049 FN050 FN051
FN052 FN053 FN054 FN055 FN056 FN057 FN058 FN059 FN060 FN061 FN062 FN063 FN064 FN065 FN066 FN067 FN068 FN069
FN070 FN071 FN072 FN073 FN074 FN075 FN076 FN077 FN078 FN079 FN080 FN081 FN082 FN083 FN084 FN085 FN086 FN087
FN088 FN089 FN090 FN091 FN092 FN093 FN094 FN095 FN096 FN097 FN098 FN099 FN100 FN101 FN102 FN103 FN104 FN105
FN106 FN107 FN108 FN109 FN110 FN111 FN112 FN113 FN114 FN115 FN116 FN117 MD01 MD02 MD03 MD04 MD05 MD06 MD07
MD08 MD09 MD10 MD11 MD12 MD13 MD14 MD15 MD16 MD17 MD18 MD19 MD20 MD21 MD22 MD23 MD24 MD25 MD26 MD27 MD28 MD29
MD30 MD31 MD32 MD33 MD34 MD35 MD36 OUT01 OUT02 OUT03 OUT04 OUT05 OUT06 POOL01 POOL02 POOL03 POOL04 POOL05
POOL06 POOL07 POOL08 POOL09 POOL10 POOL11 POOL12 POOL13 POOL14 POOL15 POOL16 POOL17 POOL18 POOL19 POOL20
POOL21 POOL22 R01 R02 R03 R04 R05 R06 R07 R08 R09 R10 R11 R12 R13 R14 R15 R16 R17 R18 R19 R20 R21 R22 R23 R24
REPORT01 REPORT02 REPORT03 REPORT04 REPORT05 REPORT06 REPORT07 REPORT08 REPORT09 REPORT10 REPORT11 REPORT12
REPORT13 REPORT14 REVIEW01 REVIEW02 REVIEW03 REVIEW04 REVIEW05 REVIEW06 REVIEW07 REVIEW08 REVIEW09 REVIEW10
REVIEW11 REVIEW12 REVIEW13 RT001 RT002 RT003 RT004 RT005 RT006 RT007 RT008 RT009 RT010 RT011 RT012 RT013 RT014
RT015 RT016 RT017 RT018 RT019 RT020 RT021 RT022 RT023 RT024 RT025 RT026 RT027 RT028 RT029 RT030 RT031 RT032
RT033 RT034 RT035 RT036 RT037 RT038 RT039 RT040 RT041 RT042 RT043 RT044 RT045 RT046 RT047 RT048 RT049 RT050
RT051 RT052 RT053 RT054 RT055 RT056 RT057 RT058 RT059 RT060 RT061 RT062 RT063 RT064 RT065 RT066 RT067 RT068
RT069 RT070 RT071 RT072 RT073 RT074 RT075 RT076 RT077 RT078 RT079 RT080 RT081 RT082 RT083 RT084 RT085 RT086
RT087 RT088 RT089 RT090 RT091 RT092 RT093 RT094 RT095 RT096 RT097 RT098 RT099 RT100 RT101 RT102 RT103 RT104
RT105 SITE01 SITE02 SITE03 SITE04 SITE05 STATE01 STATE02 STATE03 STATE04 STATE05 STATE06 STATE07 STATE08 STR01
STR02 STR03 STR04 STR05 STR06 STR07 STR08 STR09 STR10 STR11 STR12 STR13 SYS01 SYS02 SYS03 SYS04 SYS05 SYS06
SYS07 SYS08 SYS09 SYS10 SYS11 SYS12 SYS13 SYS14 SYS15 SYS16 SYS17 SYS18 SYS19 SYS20 SYS21 SYS22 SYS23 SYS24
SYS25 SYS26 SYS27 SYS28 SYS29 SYS30 SYS31 SYS32 SYS33 SYS34 SYS35 SYS36 SYS37 SYS38 SYS39 SYS40 SYS41 SYS42
SYS43 SYS44 SYS45 SYS46 SYS47 SYS48 SYS49 SYS50 UI01 UI02 UI03 UI04 UI05 UI06 UI07 UI08 UI09 UI10 UI11 UI12
UI13 UI14
`.trim().split(/\s+/));
export const isOriginalTaskId = id => originalIds.has(id);
// 本地子集缺原表 items.csv 时供测试回退；有原表处测试仍以原表为准交叉核对。
export const ORIGINAL_TASK_IDS = Object.freeze([...originalIds]);

export const MOD0912_SPECS = {
  // ================= 模块09 研究类（21 条）=================
  '09.a': study('09.a', '近期A股真实行情专项 · 纳入2026年12月以来已发生且有合法完整数据支持的阶段',
    'recent-stage-coverage', ['stageStart', 'stageEnd', 'tradeDays', 'rosterCount'],
    sm => !dayOk(sm.stageStart) || !dayOk(sm.stageEnd) ? '阶段起止须为合法日期'
      : sm.stageStart < '2026-12-01' ? '阶段起点早于 2026-12-01，不属本专项范围'
      : sm.stageEnd < sm.stageStart ? '阶段终点早于起点'
      : !intGE(sm.tradeDays, 1) || !intGE(sm.rosterCount, 1) ? 'tradeDays/rosterCount 须为正整数'
      : sm.denominator > sm.rosterCount * sm.tradeDays ? '分母超过名册×交易日（股·日）上限，疑似重复计数'
      : null,
    sm => ({ stage: [sm.stageStart, sm.stageEnd], stockDaysCap: sm.rosterCount * sm.tradeDays })),
  '09.o': study('09.o', '近期A股真实行情专项 · 研究正确拒绝的股票',
    'recent-correct-rejection', ['benchmarkReturnPct', 'rejectedReturnPct'],
    sm => deltaCheck(sm, 'rejectedReturnPct', 'benchmarkReturnPct'),
    sm => ({ excessPct: sm.rejectedReturnPct - sm.benchmarkReturnPct,
      rejectionHelped: sm.rejectedReturnPct < sm.benchmarkReturnPct })),
  '09.p': study('09.p', '近期A股真实行情专项 · 研究明显退化策略',
    'recent-degraded-strategy', ['strategy', 'baselineExpectancyPct', 'recentExpectancyPct', 'degraded'],
    sm => !fin(sm.baselineExpectancyPct) || !fin(sm.recentExpectancyPct) ? '基线/近期期望须为有限数'
      : typeof sm.degraded !== 'boolean' ? 'degraded 须为布尔'
      : sm.degraded !== (sm.recentExpectancyPct < sm.baselineExpectancyPct)
        ? '退化标记与期望变化方向不一致' : null,
    sm => ({ strategy: sm.strategy, expectancyDeltaPct: sm.recentExpectancyPct - sm.baselineExpectancyPct })),
  '09.r': study('09.r', '近期A股真实行情专项 · 研究行情异常导致漏选',
    'recent-anomaly-missed', ['anomalyKind', 'missedCount'],
    sm => !['stale', 'missing', 'conflict', 'outage', 'limit-locked'].includes(sm.anomalyKind)
        ? 'anomalyKind 须为 stale/missing/conflict/outage/limit-locked'
      : !intGE(sm.missedCount, 0) ? 'missedCount 须为非负整数'
      : sm.numerator > sm.missedCount ? '异常漏选数超过全部漏选数' : null,
    sm => ({ anomalyKind: sm.anomalyKind, anomalyShareOfMissedPct: sm.missedCount ? sm.numerator / sm.missedCount * 100 : null })),
  '41.c': study('41.c', '四类样本体系 · 研究未选中但后来表现突出的股票',
    'unselected-outperformer', ['riseThresholdPct', 'avgLaterReturnPct'],
    sm => !fin(sm.riseThresholdPct) || sm.riseThresholdPct <= 0 ? '突出阈值须为正数（%）'
      : !fin(sm.avgLaterReturnPct) ? 'avgLaterReturnPct 须为有限数'
      : sm.numerator > 0 && sm.avgLaterReturnPct <= sm.riseThresholdPct
        ? '声称突出样本均值却未过阈值，口径矛盾' : null,
    sm => ({ riseThresholdPct: sm.riseThresholdPct, avgLaterReturnPct: sm.avgLaterReturnPct })),
  '41.d': study('41.d', '四类样本体系 · 研究被排除且后来表现不佳的股票',
    'excluded-underperformer', ['excludeReason', 'avgLaterReturnPct', 'benchmarkReturnPct'],
    sm => !fin(sm.avgLaterReturnPct) || !fin(sm.benchmarkReturnPct) ? '后效/基准收益须为有限数'
      : sm.numerator > 0 && sm.avgLaterReturnPct >= sm.benchmarkReturnPct
        ? '声称表现不佳却不弱于基准，口径矛盾' : null,
    sm => ({ excludeReason: sm.excludeReason, underperformancePct: sm.benchmarkReturnPct - sm.avgLaterReturnPct })),
  '42.b': study('42.b', '成功案例研究 · 区分统计优势和偶然市场上涨',
    'edge-vs-market-luck', ['strategyReturnPct', 'marketReturnPct'],
    sm => deltaCheck(sm, 'strategyReturnPct', 'marketReturnPct')
      || (sm.denominator < 30 ? '样本不足 30 不得声称统计优势（偶然无法排除）' : null),
    sm => ({ excessPct: sm.strategyReturnPct - sm.marketReturnPct, samples: sm.denominator })),
  '44.a': study('44.a', '漏选案例研究 · 分析明显上涨股票未选原因',
    'missed-riser-reasons', ['riseThresholdPct', 'reasons'],
    sm => {
      if (!fin(sm.riseThresholdPct) || sm.riseThresholdPct <= 0) return '明显上涨阈值须为正数（%）';
      if (!Array.isArray(sm.reasons) || !sm.reasons.length) return { missing: ['sample.reasons[{reason,count}]'] };
      if (sm.reasons.some(r => !r?.reason || !intGE(r.count, 0))) return 'reasons 每项须 reason+非负整数 count';
      if (!uniq(sm.reasons.map(r => r.reason))) return '漏选原因重复分类';
      const sum = sm.reasons.reduce((a, r) => a + r.count, 0);
      return sum !== sm.numerator ? `原因计数合计 ${sum}≠漏选数 ${sm.numerator}（未归因或重复归因）` : null;
    },
    sm => ({ reasons: sm.reasons.map(r => ({ reason: r.reason, sharePct: sm.numerator ? r.count / sm.numerator * 100 : null })) })),
  '45.a': study('45.a', '正确拒绝研究 · 观察风险条件/策略门禁排除后的后效',
    'gate-rejection-aftermath', ['gateKind', 'avgAvoidedLossPct'],
    sm => !['risk', 'strategy-gate'].includes(sm.gateKind) ? 'gateKind 须为 risk/strategy-gate'
      : !fin(sm.avgAvoidedLossPct) ? 'avgAvoidedLossPct 须为有限数'
      : sm.numerator > 0 && sm.avgAvoidedLossPct <= 0 ? '声称正确拒绝却无避免损失，口径矛盾' : null,
    sm => ({ gateKind: sm.gateKind, avgAvoidedLossPct: sm.avgAvoidedLossPct })),
  '45.b': study('45.b', '正确拒绝研究 · 验证过滤条件真实价值',
    'filter-value-control', ['controlRatePct', 'filterName'],
    sm => !fin(sm.controlRatePct) || sm.controlRatePct < 0 || sm.controlRatePct > 100
        ? '对照组率须在 0–100'
      : (fin(sm.claimedDeltaPct) && !near(sm.claimedDeltaPct, sm.numerator / sm.denominator * 100 - sm.controlRatePct)
        ? '声称过滤增量与复核（过滤组率-对照组率）不符' : null),
    sm => ({ filterName: sm.filterName, controlRatePct: sm.controlRatePct,
      filterDeltaPct: sm.numerator / sm.denominator * 100 - sm.controlRatePct })),
  '48.c': study('48.c', '因子消融实验 · 识别有效因子',
    'ablation-effective-factor', ['factor', 'fullRatePct', 'ablatedRatePct', 'minEffectPct'],
    sm => deltaCheck(sm, 'fullRatePct', 'ablatedRatePct')
      || (!fin(sm.minEffectPct) || sm.minEffectPct <= 0 ? 'minEffectPct 须为正数'
        : sm.fullRatePct - sm.ablatedRatePct < sm.minEffectPct
          ? '消融后下降未达有效门槛，不得判有效因子' : null),
    sm => ({ factor: sm.factor, ablationDropPct: sm.fullRatePct - sm.ablatedRatePct })),
  '48.e': study('48.e', '因子消融实验 · 识别无效因子',
    'ablation-ineffective-factor', ['factor', 'fullRatePct', 'ablatedRatePct', 'minEffectPct'],
    sm => deltaCheck(sm, 'fullRatePct', 'ablatedRatePct')
      || (!fin(sm.minEffectPct) || sm.minEffectPct <= 0 ? 'minEffectPct 须为正数'
        : Math.abs(sm.fullRatePct - sm.ablatedRatePct) >= sm.minEffectPct
          ? '消融影响已达门槛，不得判无效因子' : null),
    sm => ({ factor: sm.factor, ablationDropPct: sm.fullRatePct - sm.ablatedRatePct })),

  // 数据增量价值：四类数据各自 kind+dataKind 双标识，串类拒绝
  '49.b': study('49.b', '数据增量价值实验 · 研究资金独立贡献',
    'data-value-capital', ['dataKind', 'baseRatePct', 'withDataRatePct'],
    sm => sm.dataKind !== 'capital' ? `数据类别串项：本条 capital，入参 ${sm.dataKind}`
      : deltaCheck(sm, 'withDataRatePct', 'baseRatePct'),
    sm => ({ dataKind: 'capital', independentDeltaPct: sm.withDataRatePct - sm.baseRatePct })),
  '49.d': study('49.d', '数据增量价值实验 · 研究新闻独立贡献',
    'data-value-news', ['dataKind', 'baseRatePct', 'withDataRatePct', 'newsFirstKnownChecked'],
    sm => sm.dataKind !== 'news' ? `数据类别串项：本条 news，入参 ${sm.dataKind}`
      : sm.newsFirstKnownChecked !== true ? '新闻须核首次可知时点（防事后新闻泄漏）'
      : deltaCheck(sm, 'withDataRatePct', 'baseRatePct'),
    sm => ({ dataKind: 'news', independentDeltaPct: sm.withDataRatePct - sm.baseRatePct })),
  '49.e': study('49.e', '数据增量价值实验 · 研究基本面独立贡献',
    'data-value-fundamental', ['dataKind', 'baseRatePct', 'withDataRatePct', 'reportPeriod'],
    sm => sm.dataKind !== 'fundamental' ? `数据类别串项：本条 fundamental，入参 ${sm.dataKind}`
      : !/^\d{4}Q[1-4]$/.test(sm.reportPeriod) ? 'reportPeriod 须为 YYYYQn（财报期防串期）'
      : deltaCheck(sm, 'withDataRatePct', 'baseRatePct'),
    sm => ({ dataKind: 'fundamental', reportPeriod: sm.reportPeriod,
      independentDeltaPct: sm.withDataRatePct - sm.baseRatePct })),
  '49.g': study('49.g', '数据增量价值实验 · 研究历史经验独立贡献',
    'data-value-history', ['dataKind', 'baseRatePct', 'withDataRatePct', 'experienceCutoffDay'],
    sm => sm.dataKind !== 'history' ? `数据类别串项：本条 history，入参 ${sm.dataKind}`
      : !dayOk(sm.experienceCutoffDay) ? 'experienceCutoffDay 须为合法日期（经验只能用截止日前样本）'
      : deltaCheck(sm, 'withDataRatePct', 'baseRatePct'),
    sm => ({ dataKind: 'history', experienceCutoffDay: sm.experienceCutoffDay,
      independentDeltaPct: sm.withDataRatePct - sm.baseRatePct })),
  // 公平排名四条：各自核一种口径一致性，字段互不通用
  '51.a': study('51.a', '公平策略排名 · 全部策略同数据口径',
    'fair-rank-same-data', ['strategies'],
    sm => !Array.isArray(sm.strategies) || sm.strategies.length < 2 ? { missing: ['sample.strategies[≥2]{id,dataHash}'] }
      : sm.strategies.some(x => !x?.id || !hash64(x.dataHash)) ? '每策略须 id+dataHash(sha256)'
      : !uniq(sm.strategies.map(x => x.id)) ? '策略 id 重复'
      : new Set(sm.strategies.map(x => x.dataHash)).size !== 1 ? '数据口径不一致（dataHash 不全同），排名不公平'
      : sm.denominator !== sm.strategies.length ? '分母须等于参评策略数' : null,
    sm => ({ strategies: sm.strategies.length, sharedDataHash: sm.strategies[0].dataHash.slice(0, 12) })),
  '51.b': study('51.b', '公平策略排名 · 全部策略同时间范围',
    'fair-rank-same-window', ['strategies'],
    sm => !Array.isArray(sm.strategies) || sm.strategies.length < 2 ? { missing: ['sample.strategies[≥2]{id,from,to}'] }
      : sm.strategies.some(x => !x?.id || !dayOk(x.from) || !dayOk(x.to) || x.from > x.to)
        ? '每策略须 id+合法 from≤to'
      : new Set(sm.strategies.map(x => `${x.from}|${x.to}`)).size !== 1 ? '时间范围不一致，排名不公平'
      : sm.denominator !== sm.strategies.length ? '分母须等于参评策略数' : null,
    sm => ({ strategies: sm.strategies.length, window: [sm.strategies[0].from, sm.strategies[0].to] })),
  '51.c': study('51.c', '公平策略排名 · 全部策略同基准',
    'fair-rank-same-benchmark', ['strategies'],
    sm => !Array.isArray(sm.strategies) || sm.strategies.length < 2 ? { missing: ['sample.strategies[≥2]{id,benchmark}'] }
      : sm.strategies.some(x => !x?.id || !x.benchmark) ? '每策略须 id+benchmark'
      : new Set(sm.strategies.map(x => x.benchmark)).size !== 1 ? '基准不一致，排名不公平'
      : sm.denominator !== sm.strategies.length ? '分母须等于参评策略数' : null,
    sm => ({ strategies: sm.strategies.length, benchmark: sm.strategies[0].benchmark })),
  '51.d': study('51.d', '公平策略排名 · 全部策略同可成交条件',
    'fair-rank-same-tradability', ['strategies'],
    sm => !Array.isArray(sm.strategies) || sm.strategies.length < 2 ? { missing: ['sample.strategies[≥2]{id,fillRule,costPct}'] }
      : sm.strategies.some(x => !x?.id || !x.fillRule || !fin(x.costPct) || x.costPct < 0)
        ? '每策略须 id+fillRule+非负 costPct'
      : new Set(sm.strategies.map(x => `${x.fillRule}|${x.costPct}`)).size !== 1
        ? '可成交条件/费用不一致，排名不公平'
      : sm.denominator !== sm.strategies.length ? '分母须等于参评策略数' : null,
    sm => ({ strategies: sm.strategies.length, fillRule: sm.strategies[0].fillRule, costPct: sm.strategies[0].costPct })),
  '53.e': study('53.e', '策略衰减检测 · 区分真实策略退化',
    'decay-vs-regime', ['strategy', 'baselineExpectancyPct', 'recentExpectancyPct',
      'regimeAdjustedExpectancyPct', 'trueDecay'],
    sm => ![sm.baselineExpectancyPct, sm.recentExpectancyPct, sm.regimeAdjustedExpectancyPct].every(fin)
        ? '基线/近期/环境调整后期望须为有限数'
      : typeof sm.trueDecay !== 'boolean' ? 'trueDecay 须为布尔'
      : sm.trueDecay !== (sm.regimeAdjustedExpectancyPct < sm.baselineExpectancyPct)
        ? '真实退化标记须以环境调整后期望为准（未调整的下降可能只是环境）' : null,
    sm => ({ strategy: sm.strategy, rawDeltaPct: sm.recentExpectancyPct - sm.baselineExpectancyPct,
      adjustedDeltaPct: sm.regimeAdjustedExpectancyPct - sm.baselineExpectancyPct })),

  // ================= 模块09 动作类 FN（13 条）=================
  FN095: action('FN095', 'adaptiveRun · 自适应研究 POST /api/research/adaptive-market',
    'adaptiveRun', '/api/research/adaptive-market',
    p => missIf(p, ['regime', 'universeCount', 'asOf'])
      || (!['bull', 'bear', 'range', 'panic', 'euphoria'].includes(p.regime) ? 'regime 须为 bull/bear/range/panic/euphoria'
        : !intGE(p.universeCount, 1) ? 'universeCount 须为正整数'
        : !dayOk(p.asOf) ? 'asOf 须为合法日期' : null),
    ['regime', 'universeCount', 'asOf']),
  FN096: action('FN096', 'complete · 完整历史研究 POST /api/research/complete-run',
    'complete', '/api/research/complete-run',
    p => missIf(p, ['from', 'to', 'rosterIncluded']) || rangeErr(p)
      || (p.rosterIncluded !== true ? '完整历史须含当时真实名册（含退市），rosterIncluded 须为 true' : null),
    ['from', 'to']),
  FN099: action('FN099', 'learnRun · 更新学习 POST /api/learn-status',
    'learnRun', '/api/learn-status',
    p => missIf(p, ['samples', 'evidenceHash', 'confirm'])
      || (!intGE(p.samples, 20) ? '学习更新样本须≥20（防单样本大改权重）'
        : !hash64(p.evidenceHash) ? 'evidenceHash 须为 sha256'
        : p.confirm !== true ? '更新学习须 confirm=true' : null),
    ['samples', 'evidenceHash']),
  FN103: action('FN103', 'scan · 导入历史扫描 POST /api/research/scan',
    'scan', '/api/research/scan',
    p => missIf(p, ['fileHash', 'rows', 'from', 'to']) || rangeErr(p)
      || (!hash64(p.fileHash) ? 'fileHash 须为 sha256（导入文件指纹）'
        : !intGE(p.rows, 1) ? 'rows 须为正整数' : null),
    ['fileHash', 'rows']),
  FN104: action('FN104', 'ledger · 导入历史账本 POST /api/research/ledger',
    'ledger', '/api/research/ledger',
    p => missIf(p, ['account', 'rows', 'fingerprint'])
      || (!intGE(p.rows, 1) ? 'rows 须为正整数'
        : !hash64(p.fingerprint) ? 'fingerprint 须为 sha256（账本指纹）' : null),
    ['account', 'rows', 'fingerprint']),
  FN106: action('FN106', 'cacheLedger · 内存回测 POST /api/research/cache-ledger',
    'cacheLedger', '/api/research/cache-ledger',
    p => missIf(p, ['cacheId', 'from', 'to', 'maxRows']) || rangeErr(p)
      || (!intGE(p.maxRows, 1) || p.maxRows > 1000000 ? '内存回测 maxRows 须在 1–1000000（内存预算）' : null),
    ['cacheId', 'from', 'to']),
  FN107: action('FN107', 'diskSave · 保存K线缓存 POST /api/research/disk-save',
    'diskSave', '/api/research/disk-save',
    p => missIf(p, ['cacheDay', 'bars', 'checksum'])
      || (!dayOk(p.cacheDay) ? 'cacheDay 须为合法日期'
        : !intGE(p.bars, 1) ? 'bars 须为正整数'
        : !hash64(p.checksum) ? 'checksum 须为 sha256' : null),
    ['cacheDay', 'bars', 'checksum']),
  FN109: action('FN109', 'diskLedger · 磁盘回测 POST /api/research/disk-ledger',
    'diskLedger', '/api/research/disk-ledger',
    p => missIf(p, ['ledgerId', 'from', 'to', 'rows']) || rangeErr(p)
      || (!intGE(p.rows, 1) ? 'rows 须为正整数' : null),
    ['ledgerId', 'rows']),
  FN111: action('FN111', 'observedRegime · 导入市场环境 POST /api/research/observed-regime',
    'observedRegime', '/api/research/observed-regime',
    p => missIf(p, ['regime', 'day', 'source'])
      || (!['bull', 'bear', 'range', 'panic', 'euphoria'].includes(p.regime) ? 'regime 枚举异常'
        : !dayOk(p.day) ? 'day 须为合法日期' : null),
    ['regime', 'day']),
  FN113: action('FN113', 'liveMarket · 市场与候选交集 POST /api/research/live-market',
    'liveMarket', '/api/research/live-market',
    p => missIf(p, ['day', 'marketCount', 'candidateCount', 'intersectionCount'])
      || (!dayOk(p.day) ? 'day 须为合法日期'
        : ![p.marketCount, p.candidateCount, p.intersectionCount].every(v => intGE(v, 0))
          ? '三计数须为非负整数'
        : p.candidateCount > p.marketCount ? '候选数超过市场数'
        : p.intersectionCount > p.candidateCount ? '交集数超过候选数（交集算术不成立）' : null),
    ['day', 'intersectionCount']),
  FN114: action('FN114', 'decisionPipeline · 研究主链 POST /api/research/decision-pipeline',
    'decisionPipeline', '/api/research/decision-pipeline',
    p => {
      const m = missIf(p, ['sampleId', 'stages']); if (m) return m;
      if (!Array.isArray(p.stages)) return 'stages 须为数组';
      const need = ['scan', 'strategy', 'decision'];
      const by = new Map(p.stages.map(x => [x?.stage, x?.sampleId]));
      const bad = need.filter(st => by.get(st) !== p.sampleId);
      return bad.length ? `主链阶段样本标识不一致/缺失：${bad.join('、')}` : null;
    },
    ['sampleId']),
  FN116: action('FN116', 'nativeDaily · 原生四体系逐日研究 POST /api/reference-strategy-research',
    'nativeDaily', '/api/reference-strategy-research',
    p => missIf(p, ['systems', 'day'])
      || (!Array.isArray(p.systems) || p.systems.length !== 4 || !uniq(p.systems)
          ? '原生四体系须恰好 4 个互不重复'
        : !dayOk(p.day) ? 'day 须为合法日期' : null),
    ['day']),
  FN117: action('FN117', 'workbook · 表格导入 POST /api/research/import-workbook',
    'workbook', '/api/research/import-workbook',
    p => missIf(p, ['fileHash', 'format', 'sheetCount', 'rows'])
      || (!hash64(p.fileHash) ? 'fileHash 须为 sha256'
        : !['xlsx', 'csv'].includes(p.format) ? 'format 须为 xlsx/csv'
        : !intGE(p.sheetCount, 1) || !intGE(p.rows, 1) ? 'sheetCount/rows 须为正整数' : null),
    ['fileHash', 'rows']),

  // ================= 模块09 路由权限 RT（15 条）=================
  RT025: route('RT025', '/api/learn-status', [E('GET'), E('POST')]),
  RT051: route('RT051', '/api/reference-strategy-research', [E('POST')]),
  RT058: route('RT058', '/api/research/adaptive-market', [E('POST')]),
  RT061: route('RT061', '/api/research/cache-ledger', [E('POST')]),
  RT062: route('RT062', '/api/research/cache-scan', [E('POST')]),
  RT064: route('RT064', '/api/research/complete-run', [E('POST')]),
  RT065: route('RT065', '/api/research/decision-pipeline', [E('POST')]),
  RT068: route('RT068', '/api/research/disk-ledger', [E('POST')]),
  RT069: route('RT069', '/api/research/disk-save', [E('POST')]),
  RT070: route('RT070', '/api/research/disk-scan', [E('POST')]),
  RT074: route('RT074', '/api/research/import-workbook', [E('POST')]),
  RT075: route('RT075', '/api/research/learning-runtime', [E('GET'), E('POST')]),
  RT080: route('RT080', '/api/research/public-factors', [E('POST')]),
  RT083: route('RT083', '/api/research/shortline', [E('GET'), E('POST')]),
  RT089: route('RT089', '/api/research/workspace', [E('GET'), E('POST')]),

  // ================= 模块09 SYS/STR/FLOW（12 条）=================
  SYS39: S('SYS39', '实盘外影子因子及学习进化不得自动改策略', 'partial', 'executed', (s, p, h) => {
    const m = missIf(p, ['proposalId', 'shadowOnly', 'autoApply', 'strategyVersionBefore', 'strategyVersionAfter']);
    if (m) return h.missing(s, m.missing);
    if (p.shadowOnly !== true) return h.rejected(s, '影子因子须 shadowOnly=true（实盘外隔离）');
    if (!Object.is(p.autoApply, false)) return h.rejected(s, '学习进化禁止自动改策略，autoApply 须为 false');
    if (p.strategyVersionBefore !== p.strategyVersionAfter)
      return h.rejected(s, '策略版本已被影子/学习改变，违反不得自动改策略');
    return h.passed(s, { proposalId: p.proposalId, strategyVersion: p.strategyVersionAfter, autoApplied: false });
  }),
  SYS40: S('SYS40', '预注册与历史样本首次可知时间独立审计', 'partial', 'executed', (s, p, h) => {
    if (!Array.isArray(p.records) || !p.records.length)
      return h.missing(s, ['records[{id,registeredAt,firstKnownAt,decisionAt,hash}]']);
    const bad = p.records.filter(r => !r?.id || !fin(r.registeredAt) || !fin(r.firstKnownAt) ||
      !fin(r.decisionAt) || !hash64(r.hash));
    if (bad.length) return h.rejected(s, '预注册记录须 id+三时点+sha256 摘要');
    const late = p.records.filter(r => r.registeredAt > r.decisionAt);
    if (late.length) return h.rejected(s, `预注册晚于决策（事后注册）：${late.map(r => r.id).join('、')}`);
    const future = p.records.filter(r => r.firstKnownAt > r.decisionAt);
    if (future.length) return h.rejected(s, `首次可知晚于决策（未来函数）：${future.map(r => r.id).join('、')}`);
    if (!uniq(p.records.map(r => r.id))) return h.rejected(s, '预注册 id 重复');
    return h.passed(s, { records: p.records.length, allPreregistered: true });
  }),
  STR02: S('STR02', '后续上涨概率与收益分布 · 按持有期统计完整分母、上涨比例、收益分位数及未成熟样本',
    'full', 'executed', (s, p, h) => {
      const m = missIf(p, ['holdingDays', 'returns', 'immatureCount']);
      if (m) return h.missing(s, m.missing);
      if (!intGE(p.holdingDays, 1)) return h.rejected(s, 'holdingDays 须为正整数');
      if (!Array.isArray(p.returns) || !p.returns.length || !p.returns.every(fin))
        return h.rejected(s, 'returns 须为非空有限数数组（已成熟样本，未成熟另计不填零）');
      if (!intGE(p.immatureCount, 0)) return h.rejected(s, 'immatureCount 须为非负整数');
      const sorted = [...p.returns].sort((a, b) => a - b);
      const q = f => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))];
      const upPct = p.returns.filter(r => r > 0).length / p.returns.length * 100;
      const median = q(0.5);
      if (fin(p.claimedUpPct) && !near(p.claimedUpPct, upPct))
        return h.rejected(s, `声称上涨比例 ${p.claimedUpPct}% 与复核 ${upPct.toFixed(2)}% 不符`, { upPct });
      if (fin(p.claimedMedianPct) && !near(p.claimedMedianPct, median, 0.01))
        return h.rejected(s, `声称中位数 ${p.claimedMedianPct}% 与复核 ${median}% 不符`, { median });
      const hit = T5.hitRate(p.returns, 0);
      return h.passed(s, { holdingDays: p.holdingDays, matured: p.returns.length,
        immature: p.immatureCount, denominator: p.returns.length + p.immatureCount,
        upPct, hitRatePct: hit.value, p25: q(0.25), median, p75: q(0.75) });
    }),
  STR04: S('STR04', '市场分层 · 分别核对不同市场环境的样本、收益及风险', 'partial', 'executed', (s, p, h) => {
    if (!Array.isArray(p.strata) || p.strata.length < 2)
      return h.missing(s, ['strata[≥2]{regime,n,expectancyPct,winRatePct}']);
    const bad = p.strata.filter(x => !x?.regime || !intGE(x.n, 1) || !fin(x.expectancyPct) ||
      !fin(x.winRatePct) || x.winRatePct < 0 || x.winRatePct > 100);
    if (bad.length) return h.rejected(s, '每层须 regime+正整数 n+期望+0–100 胜率');
    if (!uniq(p.strata.map(x => x.regime))) return h.rejected(s, '市场环境分层重复');
    const totalN = p.strata.reduce((a, x) => a + x.n, 0);
    const weighted = p.strata.reduce((a, x) => a + x.n * x.expectancyPct, 0) / totalN;
    if (fin(p.claimedTotalN) && p.claimedTotalN !== totalN)
      return h.rejected(s, `声称总样本 ${p.claimedTotalN}≠分层合计 ${totalN}`, { totalN });
    if (fin(p.claimedExpectancyPct) && !near(p.claimedExpectancyPct, weighted))
      return h.rejected(s, '声称总期望与分层加权复核不符', { weightedExpectancyPct: weighted });
    return h.passed(s, { regimes: p.strata.map(x => x.regime), totalN, weightedExpectancyPct: weighted });
  }),
  STR07: S('STR07', '统计可靠性 · 样本量、缺失、重复、相关性与不确定性独立报告', 'full', 'executed', (s, p, h) => {
    const m = missIf(p, ['ids', 'missingCount', 'correlation']);
    if (m) return h.missing(s, m.missing);
    if (!Array.isArray(p.ids) || !p.ids.length) return h.rejected(s, 'ids 须为非空数组');
    if (!intGE(p.missingCount, 0)) return h.rejected(s, 'missingCount 须为非负整数');
    if (!fin(p.correlation) || p.correlation < -1 || p.correlation > 1)
      return h.rejected(s, 'correlation 须在 -1–1');
    const unique = new Set(p.ids).size;
    const duplicates = p.ids.length - unique;
    if (fin(p.claimedDuplicates) && p.claimedDuplicates !== duplicates)
      return h.rejected(s, `声称重复 ${p.claimedDuplicates}≠复核 ${duplicates}`, { duplicates });
    const effectiveN = unique - p.missingCount;
    if (effectiveN < 0) return h.rejected(s, '缺失数超过去重样本数，有效样本为负');
    if (fin(p.claimedEffectiveN) && p.claimedEffectiveN !== effectiveN)
      return h.rejected(s, `声称有效样本 ${p.claimedEffectiveN}≠复核 ${effectiveN}`, { effectiveN });
    // 相关性越高有效信息越少：粗略不确定性放大因子 1/sqrt(1-|rho|) 仅作报告量
    const uncertaintyFactor = Math.abs(p.correlation) >= 1 ? null : 1 / Math.sqrt(1 - Math.abs(p.correlation));
    return h.passed(s, { rawN: p.ids.length, unique, duplicates, missing: p.missingCount,
      effectiveN, correlation: p.correlation, uncertaintyFactor });
  }),
  STR08: S('STR08', '未来数据泄漏 · 只用当时可得的行情、财报、公告及版本', 'partial', 'executed', (s, p, h) => {
    const m = missIf(p, ['features', 'decisionTime']);
    if (m) return h.missing(s, m.missing);
    if (!Array.isArray(p.features) || !p.features.length) return h.rejected(s, 'features 须为非空数组');
    const kinds = ['quote', 'financial-report', 'announcement', 'version'];
    const badKind = p.features.filter(f => !kinds.includes(f?.kind));
    if (badKind.length) return h.rejected(s, `特征类别须为 ${kinds.join('/')}，异常：${badKind.map(f => f?.name ?? '?').join('、')}`);
    const r = T5.noLookahead(p.features, p.decisionTime);
    if (!r.ok) return h.rejected(s, `未来数据泄漏：${r.violations.join('、')}`, r);
    const noVersion = p.features.filter(f => f.kind === 'version' && !f.version);
    if (noVersion.length) return h.rejected(s, '版本类特征须标 version（当时版本，不得用现版回填）');
    return h.passed(s, { features: p.features.length, kinds: [...new Set(p.features.map(f => f.kind))] });
  }),
  STR09: S('STR09', '幸存者偏差 · 使用当时真实名册，包含后来退市、停牌证券', 'partial', 'executed', (s, p, h) => {
    const m = missIf(p, ['roster', 'asOfDay']);
    if (m) return h.missing(s, m.missing);
    if (!dayOk(p.asOfDay)) return h.rejected(s, 'asOfDay 须为合法日期（当时名册时点）');
    if (!Array.isArray(p.roster) || !p.roster.length) return h.rejected(s, 'roster 须为非空数组');
    const bad = p.roster.filter(x => !code6(x?.code) ||
      !['listed', 'delisted', 'suspended', 'ST'].includes(x?.status));
    if (bad.length) return h.rejected(s, '名册每项须六位 code+status(listed/delisted/suspended/ST)');
    if (!uniq(p.roster.map(x => x.code))) return h.rejected(s, '名册代码重复');
    const delisted = p.roster.filter(x => x.status === 'delisted').length;
    const suspended = p.roster.filter(x => x.status === 'suspended').length;
    if (fin(p.claimedDelisted) && p.claimedDelisted !== delisted)
      return h.rejected(s, `声称退市数 ${p.claimedDelisted}≠复核 ${delisted}`, { delisted });
    if (delisted === 0 || suspended === 0)
      return h.result(s, 'partial', '名册未含退市或停牌证券，幸存者偏差未排除（不冒充已核）',
        { roster: p.roster.length, delisted, suspended });
    return h.passed(s, { roster: p.roster.length, delisted, suspended, asOfDay: p.asOfDay });
  }),
  STR10: S('STR10', '参数过拟合 · 冻结参数版本，记录试验与选择过程，禁止为历史成绩改阈值',
    'partial', 'executed', (s, p, h) => {
      const m = missIf(p, ['trials', 'frozenParamsHash', 'selectedParamsHash', 'thresholdChangedAfterFreeze']);
      if (m) return h.missing(s, m.missing);
      if (!Array.isArray(p.trials) || !p.trials.length) return h.rejected(s, 'trials 须记录全部试验（非空）');
      const bad = p.trials.filter(t => !hash64(t?.paramsHash) || !fin(t?.score));
      if (bad.length) return h.rejected(s, '每次试验须 paramsHash(sha256)+score');
      if (!hash64(p.frozenParamsHash) || !hash64(p.selectedParamsHash))
        return h.rejected(s, '冻结/选中参数摘要须为 sha256');
      if (!Object.is(p.thresholdChangedAfterFreeze, false))
        return h.rejected(s, '冻结后改阈值：为历史成绩调参，禁止');
      if (p.selectedParamsHash !== p.frozenParamsHash)
        return h.rejected(s, '选中参数与冻结版本不一致');
      if (!p.trials.some(t => t.paramsHash === p.selectedParamsHash))
        return h.rejected(s, '选中参数不在试验记录中（选择过程不可追溯）');
      const best = Math.max(...p.trials.map(t => t.score));
      if (fin(p.claimedBestScore) && !near(p.claimedBestScore, best, 0.01))
        return h.rejected(s, `声称最佳分 ${p.claimedBestScore}≠试验复核 ${best}`, { best });
      return h.passed(s, { trials: p.trials.length, bestScore: best, frozen: true });
    }),
  STR11: S('STR11', '样本外验证 · 按时间隔离训练与验证，防持有窗口重叠泄漏', 'full', 'executed', (s, p, h) => {
    const m = missIf(p, ['samples', 'holdingDays']);
    if (m) return h.missing(s, m.missing);
    if (!intGE(p.holdingDays, 1)) return h.rejected(s, 'holdingDays 须为正整数');
    if (p.shuffled === true) return h.rejected(s, '禁止随机打乱切分（时间泄漏）');
    const purge = p.purge ?? p.holdingDays;
    if (!intGE(purge, 0) || purge < p.holdingDays)
      return h.rejected(s, `隔离带 purge=${purge} 小于持有期 ${p.holdingDays}，持有窗口重叠泄漏`);
    const r = T5.timeSplit(p.samples, p.ratios || [0.6, 0.2, 0.2], purge);
    if (r.kind === 'missing') return h.rejected(s, `时间切分失败：${r.reason}`, r);
    return h.passed(s, { train: r.train.length, valid: r.valid.length, test: r.test.length, purge: r.purge,
      boundaries: [r.train.at(-1).time, r.valid[0].time, r.valid.at(-1).time, r.test[0].time] });
  }),
  STR13: S('STR13', '失效与预警 · 检验绩效衰减和风险预警，真实历史独立验证前不得自动晋级或改策略',
    'partial', 'executed', (s, p, h) => {
      const m = missIf(p, ['recentReturns', 'alertState', 'autoPromote', 'autoModifyStrategy']);
      if (m) return h.missing(s, m.missing);
      if (!Object.is(p.autoPromote, false) || !Object.is(p.autoModifyStrategy, false))
        return h.rejected(s, '独立验证前禁止自动晋级/自动改策略');
      if (!Array.isArray(p.recentReturns) || !p.recentReturns.every(fin))
        return h.rejected(s, 'recentReturns 须为有限数数组');
      const health = T5.strategyHealth(p.recentReturns, p.minSamples ?? 30);
      if (health.health === 'unknown')
        return h.result(s, 'partial', `样本不足不判失效（${health.total} 条），预警状态保持 ${p.alertState}`,
          { health, alertState: p.alertState });
      const level = health.health === 'degraded' ? 'warning' : 'normal';
      const alert = T4.riskAlert(p.alertState, level);
      if (alert.state === 'unknown') return h.rejected(s, `预警状态异常：${p.alertState}`, { health });
      return h.passed(s, { health, alert });
    }),
  FLOW09: S('FLOW09', '跟踪到自动复盘 · 核同一真实样本全链标识', 'partial', 'executed', (s, p, h) => {
    const m = missIf(p, ['sampleId', 'chain']);
    if (m) return h.missing(s, m.missing);
    if (!Array.isArray(p.chain)) return h.rejected(s, 'chain 须为数组');
    const need = ['signal', 'tracking', 'review'];
    const by = new Map(p.chain.map(x => [x?.stage, x]));
    const bad = need.filter(st => by.get(st)?.sampleId !== p.sampleId);
    if (bad.length) return h.rejected(s, `跟踪→复盘全链标识不一致/缺失阶段：${bad.join('、')}`);
    const times = need.map(st => by.get(st).at);
    if (!times.every(fin)) return h.rejected(s, '各阶段须带时点 at');
    if (!(times[0] <= times[1] && times[1] <= times[2]))
      return h.rejected(s, '阶段时点逆序（复盘早于跟踪/信号）');
    return h.passed(s, { sampleId: p.sampleId, stages: need, spanMs: times[2] - times[0] });
  }),
  FLOW10: S('FLOW10', '复盘到效果评估 · 核同一真实样本全链标识', 'partial', 'executed', (s, p, h) => {
    const m = missIf(p, ['sampleId', 'chain', 'reviewEvidence']);
    if (m) return h.missing(s, m.missing);
    if (!Array.isArray(p.chain)) return h.rejected(s, 'chain 须为数组');
    const need = ['review', 'evaluation'];
    const by = new Map(p.chain.map(x => [x?.stage, x]));
    const bad = need.filter(st => by.get(st)?.sampleId !== p.sampleId);
    if (bad.length) return h.rejected(s, `复盘→评估全链标识不一致/缺失阶段：${bad.join('、')}`);
    const ev = T5.reviewEvidence(p.reviewEvidence);
    if (!ev.complete) return h.rejected(s, `复盘证据不全，不得进入效果评估：${ev.missing.join('、')}`, ev);
    if (p.reviewEvidence.code !== by.get('review').code && by.get('review').code !== undefined)
      return h.rejected(s, '复盘证据代码与链上代码串股');
    const learn = T5.learningState('reviewed', p.reviewEvidence);
    return h.passed(s, { sampleId: p.sampleId, stages: need, learnable: ev.learnable, learning: learn.state });
  }),

  // ================= 模块12 验收/报告/状态/交付（27 条）=================
  // 报告类 passState=partial：证据与算术复核通过≠正式验收通过。
  '80.i': A('80.i', '全系统最终实验评价 · 形成四类样本研究', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.categories) || !p.categories.length)
      return h.missing(s, ['categories[{kind,count}]（四类样本）']);
    const kinds = ['selected', 'unselected-outperformer', 'excluded-good', 'excluded-bad'];
    const got = p.categories.map(c => c?.kind);
    const missingKinds = kinds.filter(k => !got.includes(k));
    if (missingKinds.length) return h.rejected(s, `四类样本缺类：${missingKinds.join('、')}`);
    if (!uniq(got)) return h.rejected(s, '样本类别重复');
    if (p.categories.some(c => !intGE(c.count, 0))) return h.rejected(s, '每类 count 须为非负整数');
    const total = p.categories.reduce((a, c) => a + c.count, 0);
    if (fin(p.claimedTotal) && p.claimedTotal !== total)
      return h.rejected(s, `声称总样本 ${p.claimedTotal}≠四类合计 ${total}`, { total });
    if (total === 0) return h.result(s, 'missing', '四类样本全为零，无可评价样本', { total });
    return h.passed(s, { total, shares: Object.fromEntries(p.categories.map(c => [c.kind, c.count / total * 100])) });
  }),
  '80.p': A('80.p', '全系统最终实验评价 · 上述每项均有实际运行能力及可追溯证据，不能只有报告',
    'partial', 'partial', (s, p, h) => {
      if (!Array.isArray(p.items) || !p.items.length)
        return h.missing(s, ['items[{id,runLogHash,reportOnly}]']);
      const reportOnly = p.items.filter(x => x?.reportOnly === true || !hash64(x?.runLogHash));
      if (reportOnly.length)
        return h.rejected(s, `只有报告、无实际运行证据：${reportOnly.map(x => x?.id ?? '?').join('、')}`);
      if (!uniq(p.items.map(x => x.id))) return h.rejected(s, '评价项 id 重复');
      return h.passed(s, { items: p.items.length, withRunEvidence: p.items.length });
    }),
  REPORT01: A('REPORT01', '底层架构体检结果', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.modules) || !p.modules.length)
      return h.missing(s, ['modules[{name,checked,issues}]']);
    const bad = p.modules.filter(x => !x?.name || typeof x.checked !== 'boolean' || !intGE(x.issues, 0));
    if (bad.length) return h.rejected(s, '每模块须 name+checked 布尔+非负 issues');
    if (!uniq(p.modules.map(x => x.name))) return h.rejected(s, '模块重复体检');
    const checked = p.modules.filter(x => x.checked).length;
    const coveragePct = checked / p.modules.length * 100;
    if (fin(p.claimedCoveragePct) && !near(p.claimedCoveragePct, coveragePct))
      return h.rejected(s, `声称体检覆盖 ${p.claimedCoveragePct}%≠复核 ${coveragePct.toFixed(2)}%`, { coveragePct });
    const issues = p.modules.reduce((a, x) => a + x.issues, 0);
    // batch70：issues>0 未达标，不得 partial 冒充体检通过
    if (issues > 0)
      return h.rejected(s, `架构体检存在 ${issues} 个问题，未达标（不计通过）`,
        { coveragePct, issues, unmet: true });
    if (checked < p.modules.length)
      return h.result(s, 'partial', '架构体检未全覆盖，未查模块不得报无问题（未达标）',
        { coveragePct, issues, unmet: true });
    return h.passed(s, { modules: p.modules.length, coveragePct, issues });
  }),
  REPORT02: A('REPORT02', '行情来源及真实数据质量', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.sources) || !p.sources.length)
      return h.missing(s, ['sources[{id,coveragePct,staleRatePct,conflictRatePct}]']);
    const bad = p.sources.filter(x => !x?.id || ![x.coveragePct, x.staleRatePct, x.conflictRatePct]
      .every(v => fin(v) && v >= 0 && v <= 100));
    if (bad.length) return h.rejected(s, '逐源覆盖/过期/冲突率须在 0–100');
    if (!uniq(p.sources.map(x => x.id))) return h.rejected(s, '行情源 id 重复');
    const worstStale = Math.max(...p.sources.map(x => x.staleRatePct));
    if (fin(p.claimedWorstStalePct) && !near(p.claimedWorstStalePct, worstStale, 0.01))
      return h.rejected(s, `声称最差过期率 ${p.claimedWorstStalePct}%≠复核 ${worstStale}%`, { worstStale });
    if (p.sources.some(x => x.synthetic === true))
      return h.rejected(s, '含合成/演示数据，不得报真实数据质量');
    return h.passed(s, { sources: p.sources.length, worstStalePct: worstStale,
      minCoveragePct: Math.min(...p.sources.map(x => x.coveragePct)) });
  }),
  REPORT05: A('REPORT05', '全市场扫描覆盖率及真实时效', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['rosterCount', 'coveredCount', 'elapsedMs']);
    if (m) return h.missing(s, m.missing);
    if (!intGE(p.rosterCount, 1) || !intGE(p.coveredCount, 0) || !fin(p.elapsedMs) || p.elapsedMs < 0)
      return h.rejected(s, '名册/覆盖须整数、elapsedMs 非负');
    if (p.coveredCount > p.rosterCount) return h.rejected(s, '覆盖数超过名册数');
    const coveragePct = p.coveredCount / p.rosterCount * 100;
    if (fin(p.claimedCoveragePct) && !near(p.claimedCoveragePct, coveragePct))
      return h.rejected(s, `声称覆盖率 ${p.claimedCoveragePct}%≠复核 ${coveragePct.toFixed(2)}%`, { coveragePct });
    const budgetMs = fin(p.budgetMs) ? p.budgetMs : 600000;
    if (p.elapsedMs > budgetMs)
      return h.rejected(s, `扫描耗时 ${p.elapsedMs}ms 超预算 ${budgetMs}ms（全市场 10 分钟口径）`,
        { coveragePct, elapsedMs: p.elapsedMs, budgetMs });
    return h.passed(s, { coveragePct, elapsedMs: p.elapsedMs, budgetMs });
  }),
  REPORT06: A('REPORT06', '策略正确性及有效性', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.strategies) || !p.strategies.length)
      return h.missing(s, ['strategies[{id,samples,hitRatePct,expectancyPct}]']);
    const bad = p.strategies.filter(x => !x?.id || !intGE(x.samples, 0) ||
      !fin(x.hitRatePct) || x.hitRatePct < 0 || x.hitRatePct > 100 || !fin(x.expectancyPct));
    if (bad.length) return h.rejected(s, '每策略须 id+样本数+0–100 命中率+期望');
    const thin = p.strategies.filter(x => x.samples < 30);
    const totalN = p.strategies.reduce((a, x) => a + x.samples, 0);
    if (totalN === 0) return h.result(s, 'missing', '策略样本全为零，有效性不可判', { totalN });
    const weighted = p.strategies.reduce((a, x) => a + x.samples * x.expectancyPct, 0) / totalN;
    if (fin(p.claimedExpectancyPct) && !near(p.claimedExpectancyPct, weighted))
      return h.rejected(s, '声称总期望与样本加权复核不符', { weightedExpectancyPct: weighted });
    if (thin.length)
      return h.result(s, 'partial', `样本不足 30 的策略不得判有效：${thin.map(x => x.id).join('、')}`,
        { totalN, weightedExpectancyPct: weighted });
    return h.passed(s, { strategies: p.strategies.length, totalN, weightedExpectancyPct: weighted });
  }),
  REPORT07: A('REPORT07', '完整业务流程实际运行', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.flows) || !p.flows.length)
      return h.missing(s, ['flows[{name,steps,passedSteps,ranAt}]']);
    const bad = p.flows.filter(x => !x?.name || !intGE(x.steps, 1) || !intGE(x.passedSteps, 0) ||
      x.passedSteps > x.steps || !fin(x.ranAt));
    if (bad.length) return h.rejected(s, '每流程须 name+steps≥1+passedSteps≤steps+实际运行 ranAt');
    const steps = p.flows.reduce((a, x) => a + x.steps, 0);
    const passedSteps = p.flows.reduce((a, x) => a + x.passedSteps, 0);
    const passRatePct = passedSteps / steps * 100;
    if (fin(p.claimedPassRatePct) && !near(p.claimedPassRatePct, passRatePct))
      return h.rejected(s, `声称流程通过率 ${p.claimedPassRatePct}%≠复核 ${passRatePct.toFixed(2)}%`, { passRatePct });
    const incomplete = p.flows.filter(x => x.passedSteps < x.steps).map(x => x.name);
    if (incomplete.length)
      return h.result(s, 'partial', `业务流程未全走通：${incomplete.join('、')}`, { passRatePct, incomplete });
    return h.passed(s, { flows: p.flows.length, steps, passRatePct });
  }),
  REPORT09: A('REPORT09', '安全、权限、风控和故障恢复', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.checks) || !p.checks.length)
      return h.missing(s, ['checks[{area,passed}]']);
    const areas = ['security', 'permission', 'risk', 'recovery'];
    const got = new Set(p.checks.map(c => c?.area));
    const missingAreas = areas.filter(a => !got.has(a));
    if (missingAreas.length) return h.rejected(s, `四域核查缺域：${missingAreas.join('、')}`);
    if (p.checks.some(c => !areas.includes(c.area) || typeof c.passed !== 'boolean'))
      return h.rejected(s, 'checks 每项须 area 四域之一+passed 布尔');
    const passedCount = p.checks.filter(c => c.passed).length;
    if (fin(p.claimedPassed) && p.claimedPassed !== passedCount)
      return h.rejected(s, `声称通过 ${p.claimedPassed}≠复核 ${passedCount}`, { passedCount });
    const failedAreas = [...new Set(p.checks.filter(c => !c.passed).map(c => c.area))];
    if (failedAreas.length)
      return h.result(s, 'partial', `存在未通过域：${failedAreas.join('、')}`, { passedCount, total: p.checks.length });
    return h.passed(s, { checks: p.checks.length, passedCount, areas });
  }),
  REPORT10: A('REPORT10', '长期运行与性能', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['uptimeMs', 'cpuPct', 'memMb', 'p95Ms', 'budgets']);
    if (m) return h.missing(s, m.missing);
    if (!isObj(p.budgets)) return h.rejected(s, 'budgets 须为对象{maxCpuPct,maxMemMb,maxP95Ms,minUptimeMs}');
    const bm = missIf(p.budgets, ['maxCpuPct', 'maxMemMb', 'maxP95Ms', 'minUptimeMs']);
    if (bm) return h.missing(s, bm.missing.map(k => `budgets.${k}`));
    if (![p.uptimeMs, p.cpuPct, p.memMb, p.p95Ms].every(v => fin(v) && v >= 0))
      return h.rejected(s, '运行指标须为非负有限数');
    const over = [];
    if (p.cpuPct > p.budgets.maxCpuPct) over.push('cpu');
    if (p.memMb > p.budgets.maxMemMb) over.push('mem');
    if (p.p95Ms > p.budgets.maxP95Ms) over.push('p95');
    if (p.uptimeMs < p.budgets.minUptimeMs) over.push('uptime-short');
    if (over.length) return h.rejected(s, `长稳/性能超预算：${over.join('、')}`,
      { uptimeMs: p.uptimeMs, cpuPct: p.cpuPct, memMb: p.memMb, p95Ms: p.p95Ms });
    return h.passed(s, { uptimeMs: p.uptimeMs, cpuPct: p.cpuPct, memMb: p.memMb, p95Ms: p.p95Ms });
  }),
  REPORT12: A('REPORT12', '问题、根因、修复及验证', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.issues) || !p.issues.length)
      return h.missing(s, ['issues[{id,rootCause,fix,verified}]']);
    const bad = p.issues.filter(x => !x?.id || !x.rootCause || !x.fix || typeof x.verified !== 'boolean');
    if (bad.length) return h.rejected(s, '每问题须 id+rootCause+fix+verified 布尔（只报问题不报根因不算）');
    if (!uniq(p.issues.map(x => x.id))) return h.rejected(s, '问题 id 重复');
    const verified = p.issues.filter(x => x.verified).length;
    if (fin(p.claimedVerified) && p.claimedVerified !== verified)
      return h.rejected(s, `声称已验证 ${p.claimedVerified}≠复核 ${verified}`, { verified });
    if (verified < p.issues.length)
      return h.result(s, 'partial', '仍有问题未验证修复', { verified, total: p.issues.length });
    return h.passed(s, { issues: p.issues.length, verified });
  }),
  REPORT13: A('REPORT13', '未通过与未完成及解决方案', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.items)) return h.missing(s, ['items[{id,status,plan,nextWindow}]']);
    // batch70 fail-closed：空数组不得报 openItems=0 假通过——本层无权威
    // 验收统计可对账，自报空清单不构成「无未完成项」证据。
    if (!p.items.length)
      return h.rejected(s, '未完成项清单为空且无权威验收统计对账，fail-closed 不报 openItems=0',
        { openItems: null, failClosed: true });
    const bad = p.items.filter(x => !x?.id || !['failed', 'blocked', 'untested'].includes(x.status) ||
      !x.plan || !x.nextWindow);
    if (bad.length) return h.rejected(s, '每项须 id+status(failed/blocked/untested)+plan+nextWindow');
    if (!uniq(p.items.map(x => x.id))) return h.rejected(s, '未完成项 id 重复');
    const byStatus = Object.fromEntries(['failed', 'blocked', 'untested']
      .map(st => [st, p.items.filter(x => x.status === st).length]));
    return h.passed(s, { openItems: p.items.length, byStatus });
  }),
  REPORT14: A('REPORT14', '受测版本、提交记录和测试证据', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['version', 'commit', 'testStats', 'evidence']);
    if (m) return h.missing(s, m.missing);
    if (typeof p.commit !== 'string' || !/^[a-f0-9]{7,64}$/i.test(p.commit))
      return h.rejected(s, 'commit 须为 7–64 位十六进制提交号');
    if (!isObj(p.testStats)) return h.rejected(s, 'testStats 须为对象{total,passed,failed,skipped}');
    const { total, passed, failed, skipped = 0 } = p.testStats;
    if (![total, passed, failed, skipped].every(v => intGE(v, 0)) || total <= 0)
      return h.rejected(s, 'testStats 须为非负整数且 total>0');
    if (passed + failed + skipped !== total)
      return h.rejected(s, `测试统计不平：${passed}+${failed}+${skipped}≠${total}`, { total });
    const ec = T4.evidenceComplete(p.evidence);
    if (!ec.complete) return h.rejected(s, `测试证据不全：${ec.missing.join('、')}`, ec);
    if (p.evidence.revision && !String(p.commit).startsWith(String(p.evidence.revision).slice(0, 7)) &&
        !String(p.evidence.revision).startsWith(String(p.commit).slice(0, 7)))
      return h.rejected(s, '证据 revision 与受测 commit 不一致（证据串版）');
    // batch70：全失败/零通过未达标 rejected；有失败 partial 亦明示未达标
    if (passed === 0)
      return h.rejected(s, `测试零通过（passed=0/${total}，failed=${failed}），未达标（不计通过）`,
        { total, passed, failed, skipped, unmet: true });
    if (failed > 0)
      return h.result(s, 'partial', `测试证据结构通过但存在 ${failed} 个失败，未达标（不计通过）`,
        { version: p.version, commit: p.commit, total, passed, failed, skipped,
          passRatePct: passed / total * 100, unmet: true });
    return h.passed(s, { version: p.version, commit: p.commit, total, passed, failed,
      passRatePct: passed / total * 100 });
  }),
  // 全链路异常传播八态（batch70）：每态注入点/下游期望/展示口径各不相同，
  // trace 须覆盖全阶段（含首阶段）且阶段不重复；自报上限 partial。
  STATE01: A('STATE01', '正常 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    if (p.injectedState === undefined) return h.missing(s, ['injectedState（须为 normal）', 'trace[{stage,state}]']);
    if (p.injectedState !== 'normal') return h.rejected(s, `状态串项：本条 normal，入参 ${p.injectedState}`);
    const te = traceErr(p, 'normal', ['normal']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { stages: p.trace.length, finalState: 'normal' });
  }),
  STATE02: A('STATE02', '缺失 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    if (p.injectedState === undefined) return h.missing(s, ['injectedState（须为 missing）', 'trace', 'displayedValue']);
    if (p.injectedState !== 'missing') return h.rejected(s, `状态串项：本条 missing，入参 ${p.injectedState}`);
    if (!('displayedValue' in p)) return h.missing(s, ['displayedValue（null/—，缺失不显假零）']);
    if (p.displayedValue === 0) return h.rejected(s, '缺失显假零（须显 —/null）');
    if (p.displayedValue !== null && p.displayedValue !== '—')
      return h.rejected(s, '缺失态展示值须为 null/—');
    const te = traceErr(p, 'missing', ['missing', 'isolated']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { stages: p.trace.length, finalState: p.trace.at(-1).state, displayedValue: null });
  }),
  STATE03: A('STATE03', '过期 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'trace', 'ageMs', 'ttlMs', 'labeledRealtime']);
    if (m) return h.missing(s, m.missing);
    if (p.injectedState !== 'stale') return h.rejected(s, `状态串项：本条 stale，入参 ${p.injectedState}`);
    if (!fin(p.ageMs) || !fin(p.ttlMs) || p.ttlMs <= 0) return h.rejected(s, 'ageMs/ttlMs 须为有限数且 ttl>0');
    if (p.ageMs <= p.ttlMs) return h.rejected(s, '数据年龄未超 TTL，不属过期态（注入无效）');
    if (!Object.is(p.labeledRealtime, false)) return h.rejected(s, '过期数据冒充实时');
    const te = traceErr(p, 'stale', ['stale', 'isolated']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { ageMs: p.ageMs, ttlMs: p.ttlMs, overdueMs: p.ageMs - p.ttlMs, stages: p.trace.length });
  }),
  STATE04: A('STATE04', '冲突 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'trace', 'sourceValues']);
    if (m) return h.missing(s, m.missing);
    if (p.displayedValue === undefined) return h.missing(s, ['displayedValue（null/conflict 隔离标记）']);
    if (p.injectedState !== 'conflict') return h.rejected(s, `状态串项：本条 conflict，入参 ${p.injectedState}`);
    if (!Array.isArray(p.sourceValues) || p.sourceValues.length < 2 || !p.sourceValues.every(fin))
      return h.rejected(s, '冲突须保留 ≥2 个来源值');
    if (new Set(p.sourceValues).size < 2) return h.rejected(s, '来源值全同，不属冲突态（注入无效）');
    const avg = p.sourceValues.reduce((a, v) => a + v, 0) / p.sourceValues.length;
    if (fin(p.displayedValue) && near(p.displayedValue, avg, 1e-9))
      return h.rejected(s, '冲突值被平均展示（须隔离，不平均）');
    if (p.displayedValue !== null && p.displayedValue !== 'conflict')
      return h.rejected(s, '冲突态展示须为 null/conflict 隔离标记');
    const te = traceErr(p, 'conflict', ['conflict', 'isolated']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { sourceValues: p.sourceValues, isolated: true, stages: p.trace.length });
  }),
  STATE05: A('STATE05', '断网 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'trace', 'retryBackoffMs', 'queuePreserved', 'freshClaimed']);
    if (m) return h.missing(s, m.missing);
    if (p.injectedState !== 'offline') return h.rejected(s, `状态串项：本条 offline，入参 ${p.injectedState}`);
    if (!fin(p.retryBackoffMs) || p.retryBackoffMs <= 0) return h.rejected(s, '断网须退避重试（backoff>0），禁忙重试撞源');
    if (p.queuePreserved !== true) return h.rejected(s, '断网期间队列/待发未保留');
    if (!Object.is(p.freshClaimed, false)) return h.rejected(s, '断网期间冒充新鲜数据');
    const te = traceErr(p, 'offline', ['offline', 'stale', 'isolated']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { retryBackoffMs: p.retryBackoffMs, queuePreserved: true, stages: p.trace.length });
  }),
  STATE06: A('STATE06', '接口异常 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'trace', 'httpStatus', 'fallbackLabeled']);
    if (m) return h.missing(s, m.missing);
    if (p.injectedState !== 'interface-error')
      return h.rejected(s, `状态串项：本条 interface-error，入参 ${p.injectedState}`);
    if (!intGE(p.httpStatus, 400) || p.httpStatus > 599)
      return h.rejected(s, '接口异常须 httpStatus 400–599（注入无效或口径错）');
    if (p.fallbackLabeled !== true) return h.rejected(s, '降级/备源数据须标注来源，不得冒充主源');
    const te = traceErr(p, 'interface-error', ['interface-error', 'isolated', 'stale']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { httpStatus: p.httpStatus, fallbackLabeled: true, stages: p.trace.length });
  }),
  STATE07: A('STATE07', '权限受限 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'role', 'route', 'method', 'denied', 'leakedFields', 'trace']);
    if (m) return h.missing(s, m.missing);
    if (p.injectedState !== 'permission-denied')
      return h.rejected(s, `状态串项：本条 permission-denied，入参 ${p.injectedState}`);
    const perm = permissionFor(p.role, p.method, p.route);
    if (perm.allow) return h.rejected(s, `该角色实际可达 ${p.method} ${p.route}，不属权限受限态（注入无效）`);
    if (p.denied !== true) return h.rejected(s, '权限受限须明确拒绝（denied=true）');
    if (!Array.isArray(p.leakedFields) || p.leakedFields.length)
      return h.rejected(s, '拒绝响应泄漏受保护字段');
    const te = traceErr(p, 'permission-denied', ['permission-denied', 'isolated']);
    if (te) return h.rejected(s, te);
    return statePartial(h, s, { role: normalizeRole(p.role), route: p.route, denied: true, leaked: 0, stages: p.trace.length });
  }),
  STATE08: A('STATE08', '恢复 · 全链路异常传播与恢复验证', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['injectedState', 'beforeState', 'afterState', 'failureAt', 'recoveryAt',
      'backlogBefore', 'backlogAfter', 'trace']);
    if (m) return h.missing(s, m.missing);
    if (p.injectedState !== 'recovery') return h.rejected(s, `状态串项：本条 recovery，入参 ${p.injectedState}`);
    if (p.beforeState === 'normal' || !p.beforeState) return h.rejected(s, '恢复前须为异常态');
    if (p.afterState !== 'normal') return h.rejected(s, '恢复后未回到正常态');
    if (!fin(p.failureAt) || !fin(p.recoveryAt) || p.recoveryAt <= p.failureAt)
      return h.rejected(s, '恢复时点须晚于故障时点');
    if (!intGE(p.backlogBefore, 0) || !intGE(p.backlogAfter, 0)) return h.rejected(s, '积压计数须为非负整数');
    if (p.backlogAfter > p.backlogBefore) return h.rejected(s, '恢复后积压反增，未真正恢复');
    // trace 须覆盖故障→恢复全阶段：首阶段=beforeState、末阶段=normal、
    // 阶段不重复、中间不得先报 normal 后又异常（恢复后复发未标注）
    if (!Array.isArray(p.trace) || p.trace.length < 2)
      return h.rejected(s, 'trace 须为 ≥2 阶段数组（空/单阶段不覆盖故障→恢复全链，fail-closed）');
    const stages = p.trace.map(x => x?.stage);
    if (stages.some(st => typeof st !== 'string' || !st.trim()))
      return h.rejected(s, 'trace 每阶段须带非空 stage 标识');
    if (!uniq(stages)) return h.rejected(s, 'trace 阶段重复，未覆盖全阶段');
    if (p.trace[0].state !== p.beforeState)
      return h.rejected(s, `trace 首阶段状态须为恢复前异常态 ${p.beforeState}，实际 ${p.trace[0].state}`);
    if (p.trace.at(-1).state !== 'normal')
      return h.rejected(s, 'trace 末阶段未回到 normal，恢复未覆盖全链');
    const firstNormal = p.trace.findIndex(x => x.state === 'normal');
    if (p.trace.slice(firstNormal).some(x => x.state !== 'normal'))
      return h.rejected(s, 'trace 恢复为 normal 后又出现异常态（复发未标注）');
    return statePartial(h, s, { beforeState: p.beforeState, recoveryMs: p.recoveryAt - p.failureAt,
      backlogCleared: p.backlogBefore - p.backlogAfter, stages: p.trace.length });
  }),
  SITE05: A('SITE05', '交付可直达隔离入口并走通首版关键路径', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['entryKind', 'steps', 'productionTouched']);
    if (m) return h.missing(s, m.missing);
    if (p.entryKind !== 'isolated') return h.rejected(s, '入口须为隔离入口（entryKind=isolated），不得直达生产');
    if (!Object.is(p.productionTouched, false)) return h.rejected(s, '隔离验证触碰生产');
    if (!Array.isArray(p.steps) || p.steps.length < 3)
      return h.missing(s, ['steps[≥3]{name,passed}（首版关键路径）']);
    const bad = p.steps.filter(x => !x?.name || typeof x.passed !== 'boolean');
    if (bad.length) return h.rejected(s, '关键路径每步须 name+passed 布尔');
    const failed = p.steps.filter(x => !x.passed).map(x => x.name);
    if (failed.length) return h.result(s, 'partial', `关键路径未走通：${failed.join('、')}`,
      { steps: p.steps.length, failed });
    return h.passed(s, { entryKind: 'isolated', steps: p.steps.length, productionTouched: false });
  }),
  OUT01: A('OUT01', '交付有版本、哈希、受测步骤及回退说明的可部署包', 'partial', 'partial', (s, p, h) => {
    const m = missIf(p, ['version', 'packageHash', 'testedSteps', 'rollbackPlan', 'testedRevision', 'packageRevision']);
    if (m) return h.missing(s, m.missing);
    if (!hash64(p.packageHash)) return h.rejected(s, 'packageHash 须为 sha256');
    if (!Array.isArray(p.testedSteps) || !p.testedSteps.length) return h.rejected(s, '受测步骤不得为空');
    if (p.testedRevision !== p.packageRevision)
      return h.rejected(s, '受测版本与包内版本不一致（测的不是交付的）');
    return h.passed(s, { version: p.version, packageHash: p.packageHash.slice(0, 12),
      testedSteps: p.testedSteps.length, hasRollback: true });
  }),
  OUT02: A('OUT02', '逐源质量对比、覆盖率、剩余缺口及解决方案', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.sources) || !p.sources.length)
      return h.missing(s, ['sources[{id,qualityScore,coveragePct,gap,plan}]']);
    const bad = p.sources.filter(x => !x?.id || !fin(x.qualityScore) || x.qualityScore < 0 || x.qualityScore > 100 ||
      !fin(x.coveragePct) || x.coveragePct < 0 || x.coveragePct > 100);
    if (bad.length) return h.rejected(s, '逐源质量分/覆盖率须在 0–100');
    const gapNoPlan = p.sources.filter(x => x.gap && !x.plan);
    if (gapNoPlan.length) return h.rejected(s, `有缺口无解决方案：${gapNoPlan.map(x => x.id).join('、')}`);
    const avgCoverage = p.sources.reduce((a, x) => a + x.coveragePct, 0) / p.sources.length;
    if (fin(p.claimedAvgCoveragePct) && !near(p.claimedAvgCoveragePct, avgCoverage))
      return h.rejected(s, `声称平均覆盖 ${p.claimedAvgCoveragePct}%≠复核 ${avgCoverage.toFixed(2)}%`, { avgCoverage });
    const ranked = [...p.sources].sort((a, b) => b.qualityScore - a.qualityScore).map(x => x.id);
    return h.passed(s, { sources: p.sources.length, avgCoveragePct: avgCoverage, qualityRank: ranked,
      openGaps: p.sources.filter(x => x.gap).length });
  }),
  OUT03: A('OUT03', '#168去重统计、编号映射、状态及证据', 'full', 'executed', (s, p, h) => {
    const m = missIf(p, ['ids', 'mappedCount']);
    if (m) return h.missing(s, m.missing);
    if (!Array.isArray(p.ids) || !p.ids.length || p.ids.some(x => typeof x !== 'string' || !x.trim() || x !== x.trim()))
      return h.rejected(s, 'ids 须为非空字符串数组');
    if (!intGE(p.mappedCount, 0)) return h.rejected(s, 'mappedCount 须为非负整数');
    const unique = new Set(p.ids).size;
    const duplicates = p.ids.length - unique;
    if (fin(p.claimedUnique) && p.claimedUnique !== unique)
      return h.rejected(s, `声称去重后 ${p.claimedUnique}≠复核 ${unique}`, { unique });
    if (fin(p.claimedDuplicates) && p.claimedDuplicates !== duplicates)
      return h.rejected(s, `声称重复 ${p.claimedDuplicates}≠复核 ${duplicates}`, { duplicates });
    if (p.mappedCount > unique) return h.rejected(s, '已映射编号超过去重总数');
    const counts = { raw: p.ids.length, unique, duplicates, mapped: p.mappedCount,
      unmapped: unique - p.mappedCount, mappingPct: p.mappedCount / unique * 100 };
    // 仅对所提供的 #168 原表投影做逐号一致性复核。既不代签，也不把
    // 自报的 mappedCount 或局部去重算术升级成整表核验。
    if (p.originalRows == null)
      return h.result(s, 'partial', '只复算了去重算术，缺原编号、状态和证据对照', counts);
    if (!Array.isArray(p.originalRows)) return h.rejected(s, '原表须为行数组');
    const ids = new Set(p.ids), seen = new Set();
    for (const row of p.originalRows) {
      const id = row?.['编号'];
      if (!isOriginalTaskId(id) || !ids.has(id) || seen.has(id)) return h.rejected(s, '原表编号不符或重复');
      seen.add(id);
      if (!['处理中','等待外部','开发待验','正式验收'].includes(row['核对状态']) ||
          ['独立验收对象','证据或现状'].some(k => typeof row[k] !== 'string' || !row[k].trim()))
        return h.rejected(s, '验收对象、状态或证据缺失');
    }
    if (seen.size !== p.mappedCount) return h.rejected(s, '逐号映射与汇总不一致');
    if (seen.size !== originalIds.size || unique !== seen.size)
      return h.result(s, 'partial', '未覆盖原始 1229 项', counts);
    return h.passed(s, {...counts, scope:'supplied-rows-only', formallyAcceptedNew:0});
  }),
  OUT04: A('OUT04', '分批记录实际结果、依赖与下一复验窗口', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.batches) || !p.batches.length)
      return h.missing(s, ['batches[{id,result,dependsOn,nextWindow}]']);
    const bad = p.batches.filter(x => !x?.id || !['passed', 'failed', 'blocked', 'partial'].includes(x.result) ||
      !Array.isArray(x.dependsOn) || !x.nextWindow);
    if (bad.length) return h.rejected(s, '每批须 id+result+dependsOn[]+nextWindow');
    if (!uniq(p.batches.map(x => x.id))) return h.rejected(s, '批次 id 重复');
    const seen = new Set();
    for (const b of p.batches) {
      const forward = b.dependsOn.filter(d => !seen.has(d));
      if (forward.length)
        return h.rejected(s, `批次 ${b.id} 依赖未先行完成的批次：${forward.join('、')}（依赖倒置/环）`);
      seen.add(b.id);
    }
    const byResult = Object.fromEntries(['passed', 'failed', 'blocked', 'partial']
      .map(r => [r, p.batches.filter(x => x.result === r).length]));
    // batch70：任一批次 result=failed 未达标，不得 partial 冒充达标
    if (byResult.failed > 0)
      return h.rejected(s, `存在 ${byResult.failed} 个失败批次，未达标（不计通过）`,
        { batches: p.batches.length, byResult, unmet: true });
    if (byResult.blocked > 0 || byResult.partial > 0)
      return h.result(s, 'partial', '批次记录结构通过但仍有 blocked/partial 批次，未达标（不计通过）',
        { batches: p.batches.length, byResult, unmet: true });
    return h.passed(s, { batches: p.batches.length, byResult });
  }),
  OUT06: A('OUT06', '逐任务区分代码、合并、实际运行与正式验收', 'partial', 'partial', (s, p, h) => {
    if (!Array.isArray(p.items) || !p.items.length)
      return h.missing(s, ['items[{id,codeDone,merged,ran,accepted}]']);
    const bad = p.items.filter(x => !x?.id || ![x.codeDone, x.merged, x.ran, x.accepted]
      .every(v => typeof v === 'boolean'));
    if (bad.length) return h.rejected(s, '每任务四阶段须为布尔');
    const impossible = p.items.filter(x => (x.accepted && !(x.ran && x.merged && x.codeDone)) ||
      (x.merged && !x.codeDone) || (x.ran && !x.codeDone));
    if (impossible.length)
      return h.rejected(s, `阶段逻辑不可能（未运行/未合并却验收等）：${impossible.map(x => x.id).join('、')}`);
    const counts = Object.fromEntries(['codeDone', 'merged', 'ran', 'accepted']
      .map(k => [k, p.items.filter(x => x[k]).length]));
    if (fin(p.claimedAccepted) && p.claimedAccepted !== counts.accepted)
      return h.rejected(s, `声称已验收 ${p.claimedAccepted}≠复核 ${counts.accepted}（代码完成冒充验收）`, { counts });
    return h.passed(s, { items: p.items.length, counts });
  }),
  SYS50: A('SYS50', '逐模块核对历史、原实现、调用路径和测试，判别复用、接线、缺陷、重复及确缺',
    'partial', 'partial', (s, p, h) => {
      if (!Array.isArray(p.modules) || !p.modules.length)
        return h.missing(s, ['modules[{module,verdict,evidence}]（01–12）']);
      const verdicts = ['reuse', 'wiring', 'defect', 'duplicate', 'missing'];
      const bad = p.modules.filter(x => !x?.module || !verdicts.includes(x.verdict) || !x.evidence);
      if (bad.length) return h.rejected(s, `每模块须 module+verdict(${verdicts.join('/')})+evidence`);
      if (!uniq(p.modules.map(x => x.module))) return h.rejected(s, '模块重复核对');
      const expect = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
      const missingMods = expect.filter(mo => !p.modules.some(x => x.module === mo));
      if (missingMods.length)
        return h.result(s, 'partial', `逐模块核对未覆盖：${missingMods.join('、')}`,
          { covered: p.modules.length, missingMods });
      return h.passed(s, { modules: 12,
        byVerdict: Object.fromEntries(verdicts.map(v => [v, p.modules.filter(x => x.verdict === v).length])) });
    }),
};

export const MOD0912_IDS = Object.freeze(Object.keys(MOD0912_SPECS));
export const MOD09_IDS = Object.freeze(MOD0912_IDS.filter(id => MOD0912_SPECS[id].module === '09'));
export const MOD12_IDS = Object.freeze(MOD0912_IDS.filter(id => MOD0912_SPECS[id].module === '12'));
// 便捷入口：按编号分发（未知编号返回 null，不贴编号假成功）。
export function mod0912Check(id, payload, helpers) {
  const spec = MOD0912_SPECS[id];
  return spec ? spec.check(spec, payload, helpers) : null;
}
export function mod0912Summary() {
  const dist = { full: 0, partial: 0 };
  for (const id of MOD0912_IDS) dist[MOD0912_SPECS[id].level]++;
  return { total: MOD0912_IDS.length, mod09: MOD09_IDS.length, mod12: MOD12_IDS.length, dist };
}
