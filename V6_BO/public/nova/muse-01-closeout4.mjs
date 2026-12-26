// 01闭环机制（2026-12-19 22:50）：绑定 FN072/FN048/EV14/EV08
// 四号不换任务，组装供数+正式入口+证据逐号闭环。
// - EV14 缺项呈现：页面已取回包（fetched 路由表）即真实错误
//   上下文生产者——缺哪些声明路由、原因/影响/复验条件由
//   实际缺失派生，不编造；无缺失时不生产（不假造缺项）。
// - EV08 无行池三态：只认页面已取池路由回包的实际运行
//   证据（ran/judged/items），没取到=not-run、取到未判定
//   =unjudged、判定零行=zero-hit、有行=has-rows，不混同。
// - FN072 已取消；FN048 设备：须本人登录会话真值，公开源无
//   替代；本模块只做宿主回包契约核验（fetched 才认、
//   manual/injected 不升级、敏感键拒绝），无回包如实列
//   外部最后一步，不自产、不冒充。
// 产出经 deriveP1aLiveSupply supplyById 进正式入口
// executionSupply 与 116 审计（sourceKind=fetched）。
// acceptance 恒封顶，ready≠转完整/签收，326 不在此改。
import { payloadRejection } from './muse-wiring-state.mjs';
import { dispatchP1a, p1aSourceRouteFor }
  from './muse-p1a-closeout.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const CLOSEOUT4_IDS = Object.freeze(
  ['FN072', 'FN048', 'EV14', 'EV08']);
export const CLOSEOUT4_EXTERNAL = Object.freeze({
  FN072: '共享审批已取消，保留历史编号，不计通过',
  FN048: '本人登录后宿主取 GET /api/devices 真实回包供给'
    + '（count/devices 在线行，敏感标识脱敏）',
});

// 真实取数证据门（中央验收修空表假绿）：空路由表/无取数
// 记录不得派生 EV14/EV08 ready。证据须二选一且可核：
// ①表中至少一条未被判定真源拒绝的 fetched 路由回包；
// ②opts.fetchEvidence={attemptedRoutes:[...],fetchedAt}
// 记录了实际取数尝试（路由非空、时点可解析）。
export function fetchEvidenceOf(fetchedByRoute, opts = {}) {
  const table = isObj(fetchedByRoute) ? fetchedByRoute : {};
  const fetchedRoutes = Object.keys(table).filter(k =>
    k.startsWith('/api/') && isObj(table[k])
    && !payloadRejection(table[k]));
  const ev = isObj(opts.fetchEvidence) ? opts.fetchEvidence : null;
  const attempted = ev && Array.isArray(ev.attemptedRoutes)
    ? ev.attemptedRoutes.filter(r => typeof r === 'string'
      && r.startsWith('/api/')) : [];
  const fetchedAt = ev && typeof ev.fetchedAt === 'string'
    && Number.isFinite(Date.parse(ev.fetchedAt))
    ? ev.fetchedAt : null;
  const attemptedOk = attempted.length > 0 && !!fetchedAt;
  return Object.freeze({
    ok: fetchedRoutes.length > 0 || attemptedOk,
    fetchedRoutes: Object.freeze(fetchedRoutes),
    attemptedRoutes: Object.freeze(attempted), fetchedAt });
}

// EV14 生产者：fetched 路由表缺失声明路由 → 五要素。
// 无真实取数证据（空表）返回 null，不假造缺项上下文。
// watchedIds 默认四号相关路由；缺失为空返回 null。
export function produceEV14(fetchedByRoute, opts = {}) {
  if (!fetchEvidenceOf(fetchedByRoute, opts).ok) return null;
  const table = isObj(fetchedByRoute) ? fetchedByRoute : {};
  const ids = Array.isArray(opts.watchIds) && opts.watchIds.length
    ? opts.watchIds : ['FN048'];
  const missingItems = [];
  for (const id of ids) {
    const route = p1aSourceRouteFor(id);
    if (typeof route === 'string' && !isObj(table[route]))
      missingItems.push(`${id} ${route} 回包未取到`);
    else if (typeof route === 'string'
      && payloadRejection(table[route]))
      missingItems.push(`${id} ${route} 回包被判定真源拒绝`);
  }
  if (!missingItems.length) return null;
  return Object.freeze({
    missingItems: Object.freeze(missingItems),
    errorText: `页面已取回包缺 ${missingItems.length} 条声明路由`,
    cause: '未登录或宿主未供给该路由真实回包，开发侧不可自产',
    impact: '对应编号保持未判定，不显示零、不冒充正常',
    recheckCondition: '本人登录后宿主供给声明路由回包，'
      + '经正式入口 fetched 复跑逐号核对',
  });
}

// EV08 生产者：池路由回包实际运行证据派生三态。
// poolRoute 缺省取表中第一个带 items/rows 的 /api/ 路由；
// 无池回包 → not-run（本会话未运行，如实）。
export function produceEV08(fetchedByRoute, opts = {}) {
  const table = isObj(fetchedByRoute) ? fetchedByRoute : {};
  const poolId = typeof opts.poolId === 'string' && opts.poolId
    ? opts.poolId : null;
  let route = typeof opts.poolRoute === 'string'
    ? opts.poolRoute : null;
  // 池身份绑定：只认声明池路由 /api/pool(s)，任意路由
  // 自报 ran/judged 不冒充池（17红队高缺陷2）。
  const isPoolRoute = k => /^\/api\/pools?(\/|$)/.test(k);
  if (route && !isPoolRoute(route)) route = null;
  if (!route) {
    route = Object.keys(table).find(k => isPoolRoute(k)
      && isObj(table[k]) && !payloadRejection(table[k])
      && (Array.isArray(table[k].items)
        || Array.isArray(table[k].rows))) ?? null;
  }
  const body = route ? table[route] : null;
  if (!isObj(body) || payloadRejection(body)) {
    return Object.freeze({
      poolId: poolId ?? route ?? 'page-pool',
      rowCount: 0, poolState: 'not-run', claimedZeroHit: false,
      ran: false, judged: false,
    });
  }
  const rows = Array.isArray(body.items) ? body.items
    : Array.isArray(body.rows) ? body.rows : null;
  const ran = body.ran === true;
  const judged = body.judged === true;
  if (!rows || !ran || !judged) {
    return Object.freeze({
      poolId: poolId ?? route, rowCount: rows ? rows.length : 0,
      poolState: 'unjudged', claimedZeroHit: false, ran, judged,
    });
  }
  return Object.freeze({
    poolId: poolId ?? route, rowCount: rows.length,
    poolState: rows.length ? 'has-rows' : 'zero-hit',
    claimedZeroHit: rows.length === 0, ran, judged,
  });
}

// FN072 退役；FN048 宿主回包契约核验：只认 fetched 路由表中的
// 声明路由回包；manual/injected/缺失 → 外部最后一步。
export function assessLoginTruth(id, fetchedByRoute, opts = {}) {
  if (id === 'FN072') return Object.freeze({ id, route: null, state: 'retired',
    ok: false, externalLastStep: CLOSEOUT4_EXTERNAL[id] });
  const route = p1aSourceRouteFor(id);
  const table = isObj(fetchedByRoute) ? fetchedByRoute : {};
  const sourceKind = typeof opts.sourceKind === 'string'
    ? opts.sourceKind : 'undeclared';
  const body = typeof route === 'string' ? table[route] : null;
  if (sourceKind !== 'fetched' || !isObj(body)) {
    return Object.freeze({ id, route, state: 'missing',
      ok: false, externalLastStep: CLOSEOUT4_EXTERNAL[id]
        ?? '宿主供给声明路由真实回包',
      reason: sourceKind !== 'fetched'
        ? `来源 ${sourceKind} 非 fetched，不升级为真实回包`
        : '声明路由回包未取到' });
  }
  const r = dispatchP1a(id, table, opts);
  return Object.freeze({ id, route, state: r.state,
    ok: r.ok === true, missing: r.missing ?? [],
    conflicts: r.conflicts ?? [],
    externalLastStep: r.state === 'ready' ? null
      : CLOSEOUT4_EXTERNAL[id] ?? null });
}

// 四号逐号闭环评估（供数+入口派发+证据）：
// EV14/EV08 经 supplyById 直供 dispatchP1a（正式入口同路），
// FN072/FN048 经路由表核验。trulyComplete 只在 fetched
// 且 ready 且 ok 时成立；其余列最后一步缺什么。
export function assessCloseout4(fetchedByRoute, opts = {}) {
  // 缺省不自报 fetched（17红队高缺陷1）：须调用方声明
  // 且带真实取数尝试证据 fetchAttempts[{route,at,result}]。
  const sourceKind = typeof opts.sourceKind === 'string'
    ? opts.sourceKind : 'undeclared';
  const attempts = Array.isArray(opts.fetchAttempts)
    ? opts.fetchAttempts.filter(a => isObj(a)
      && typeof a.route === 'string' && a.route
      && typeof a.at === 'string' && a.at
      && typeof a.result === 'string' && a.result) : [];
  const attempted = r => attempts.some(a => a.route === r);
  const evidence = fetchEvidenceOf(fetchedByRoute, opts);
  const ev14 = produceEV14(fetchedByRoute, opts);
  const ev08 = produceEV08(fetchedByRoute, opts);
  // 无真实取数证据不供 EV08（空表 not-run 不得 ready 假绿）
  const supplyById = {
    ...(ev14 ? { EV14: ev14 } : {}),
    ...(evidence.ok ? { EV08: ev08 } : {}) };
  const rows = [];
  for (const id of ['EV14', 'EV08']) {
    const r = dispatchP1a(id, fetchedByRoute ?? {},
      { ...opts, supplyById });
    const evidenceOk = id === 'EV14'
      ? ['FN048'].every(x => {
          const rt = p1aSourceRouteFor(x);
          return typeof rt !== 'string' || attempted(rt); })
      : attempted(ev08.poolId) || attempts.some(
          a => /^\/api\/pools?(\/|$)/.test(a.route));
    const complete = sourceKind === 'fetched' && evidenceOk
      && r.state === 'ready' && r.ok === true;
    rows.push(Object.freeze({ id, state: r.state,
      ok: r.ok === true, trulyComplete: complete,
      missing: r.missing ?? [], conflicts: r.conflicts ?? [],
      lastStep: complete ? null
        : id === 'EV14' && !ev14
          ? '当前无缺项上下文，待真实缺项发生时生产者供给'
          : `补齐 ${(r.missing ?? []).join('/') || '证据'}`
            + ' 后 fetched 复跑' }));
  }
  for (const id of ['FN072', 'FN048']) {
    const a = assessLoginTruth(id, fetchedByRoute,
      { ...opts, sourceKind });
    rows.push(Object.freeze({ id, state: a.state, ok: a.ok,
      trulyComplete: a.state === 'ready' && a.ok,
      missing: a.missing ?? [], conflicts: a.conflicts ?? [],
      lastStep: a.externalLastStep }));
  }
  const order = { FN072: 0, FN048: 1, EV14: 2, EV08: 3 };
  rows.sort((a, b) => order[a.id] - order[b.id]);
  return Object.freeze({
    rows: Object.freeze(rows), supplyById: Object.freeze(supplyById),
    trulyCompleteIds: Object.freeze(
      rows.filter(r => r.trulyComplete).map(r => r.id)),
    acceptance: 'not-formally-accepted', signoffDelta: 0,
  });
}
