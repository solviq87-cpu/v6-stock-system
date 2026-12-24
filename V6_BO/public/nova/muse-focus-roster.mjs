// 06再下一波:持仓/自选重点名单真源核对 -> 重点扫描名单派生。
// 真源核对结论(2026-12-19 全仓路由/权限表核查):
//  1) 申报持仓:GET /api/holdings items[](FD101),edit-only
//     (muse-wiring-permissions EDIT_ONLY),holdingsView 校验;
//     brokerVerified 非 true 时是申报口径,不冒充券商核验持仓。
//  2) 模拟盘持仓:GET /api/paper + /api/paper/ledger 双账,
//     paperView ready(双账对账一致)才认,模拟口径与申报持仓
//     分开标注,绝不合并冒充真实持仓。
//  3) 自选/关注:全仓无 /api/watchlist 类路由、无自选真源回包
//     契约 -> state='no-route',如实标注,不造名单、不拿股票池/
//     观察池/选中股冒充自选。宿主日后供真源再接,不预埋假入口。
//  4) 选中股:页面当前选中,单独来源标注,不冒充持仓/自选全集。
// 红线:role 非 edit 不认持仓/模拟回包(编辑路由查看者不发请求,
// 本层再拦一层防调用方误传);未取数/拒绝/模拟源/串账户一律
// 不产名单并登记原因;qty 缺失或为 0 不证明持有,排除并计数;
// 名单 complete 恒 false(自选无真源,不得声称重点全集)。
import { holdingsView } from './muse-wiring-batch15.mjs';
import { paperView } from './muse-wiring-batch10.mjs';
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';

const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v)
  ? v : null;
const simSource = p => typeof p?.source === 'string' &&
  /mock|simulat|demo|fixture/i.test(p.source);

function holdingsPart(payload, role) {
  const base = { source: '/api/holdings', kind: 'declared-holdings',
    codes: [], brokerVerified: false };
  if (role !== 'edit')
    return { ...base, state: 'role-required',
      note: '申报持仓为编辑路由,查看/未知角色未取数,名单未判定' };
  if (!payload)
    return { ...base, state: 'unqueried',
      note: '未取 /api/holdings 回包,持仓名单未判定,不造名单' };
  if (payloadRejection(payload) || simulatedMarker(payload) ||
      simSource(payload))
    return { ...base, state: 'rejected',
      note: '持仓回包被判定真源拒绝或为模拟源,整组不入名单' };
  // batch95: 对象账户标识 String() 同为 [object Object],
  // 异户可绕过串户核对;标识只认字符串/有限数值。
  const acctOk = v => (typeof v === 'string' && v !== '') ||
    (typeof v === 'number' && Number.isFinite(v));
  const rawAccts = (Array.isArray(payload.items)
    ? payload.items : []).map(r => r?.accountId)
    .filter(v => v != null && v !== '');
  const itemAccts = [...new Set(rawAccts.filter(acctOk).map(String))];
  if (rawAccts.some(v => !acctOk(v)) ||
      (payload.account != null && !acctOk(payload.account)) ||
      itemAccts.length > 1 || (payload.account != null &&
      itemAccts.length === 1 &&
      itemAccts[0] !== String(payload.account)))
    return { ...base, state: 'account-cross',
      note: '持仓行账户与回包账户不一致,整组隔离不入名单' };
  const view = holdingsView(payload);
  if (view.state !== 'ready')
    return { ...base, state: `not-ready:${view.state}`,
      rejectedRows: view.rejected ?? null,
      note: `持仓回包状态 ${view.state},不产名单` };
  const codes = [];
  let zeroQty = 0, qtyUnknown = 0;
  for (const r of view.rows) {
    const qty = /^\d+$/.test(r.qtyText) ? Number(r.qtyText) : null;
    if (qty === null) { qtyUnknown++; continue; }
    if (qty === 0) { zeroQty++; continue; }
    codes.push(r.code);
  }
  // batch95: 同股多行此前 codes 重复计数,标签只数虚增。
  return { ...base, state: 'ready', codes: [...new Set(codes)],
    brokerVerified: payload.brokerVerified === true,
    rows: view.count, rejectedRows: view.rejected ?? 0,
    // 06闭环:同股 qty/price 冲突整码已隔离,逐码登记不入名单
    conflictCodes: view.conflictCodes ?? [],
    excludedZeroQty: zeroQty, excludedQtyUnknown: qtyUnknown,
    note: payload.brokerVerified === true
      ? '券商核验持仓(/api/holdings)'
      : '申报持仓(/api/holdings,未经券商核验,不冒充真实账户持仓)' };
}

function paperPart(paperPayload, ledgerPayload, role) {
  const base = { source: '/api/paper+/api/paper/ledger',
    kind: 'paper-positions', codes: [] };
  if (role !== 'edit')
    return { ...base, state: 'role-required',
      note: '模拟双账为编辑路由,查看/未知角色未取数,名单未判定' };
  if (!paperPayload || !ledgerPayload)
    return { ...base, state: 'unqueried',
      note: '未取齐模拟双账回包,模拟持仓名单未判定' };
  if (payloadRejection(paperPayload) ||
      payloadRejection(ledgerPayload) ||
      simulatedMarker(paperPayload) || simulatedMarker(ledgerPayload))
    return { ...base, state: 'rejected',
      note: '模拟双账回包被判定真源拒绝,整组不入名单' };
  const views = paperView(paperPayload, ledgerPayload);
  const ready = views.filter(v => v.state === 'ready');
  if (!ready.length)
    return { ...base, state: 'not-ready',
      accounts: views.map(v => `${v.key}:${v.state}`),
      note: '模拟双账未对账 ready,持仓不入名单(不单边取数)' };
  const codes = [];
  let zeroQty = 0;
  for (const v of ready)
    for (const p of v.positions ?? []) {
      const c = code6(String(p?.code ?? p?.symbol ?? ''));
      const qty = p?.shares ?? p?.quantity;
      if (!c || !Number.isSafeInteger(qty)) continue;
      if (qty === 0) { zeroQty++; continue; }
      if (qty > 0) codes.push(c);
    }
  return { ...base, state: 'ready',
    codes: [...new Set(codes)],
    accounts: ready.map(v => v.key),
    excludedZeroQty: zeroQty,
    note: '模拟盘持仓(双账对账一致,与申报持仓分开,不冒充真实持仓)' };
}

// 重点名单派生:四来源逐项登记状态,代码带来源标签去重合并。
// 返回可直接喂 scan bridge startFocusRound 的 {codes,label},
// label 逐来源报数+自选无真源,complete 恒 false。
export function deriveFocusRoster(input = {}) {
  const { holdingsPayload = null, paperPayload = null,
    ledgerPayload = null, watchlistPayload = null,
    selectedCode = null, role = null } =
    input && typeof input === 'object' ? input : {};
  const holdings = holdingsPart(holdingsPayload, role);
  const paper = paperPart(paperPayload, ledgerPayload, role);
  // 自选:无真源路由。调用方即便误传 payload 也不认(无契约
  // 校验口径,认了就是造名单),如实登记 no-route。
  const watchlist = { source: null, kind: 'watchlist', codes: [],
    state: 'no-route',
    note: watchlistPayload
      ? '自选无真源路由/契约,传入回包不认,不造名单'
      : '自选无真源路由(/api/watchlist 不存在),名单未判定,不造名单' };
  const sel = code6(typeof selectedCode === 'string'
    ? selectedCode.trim() : null);
  const selected = { source: 'page-selected', kind: 'selected',
    codes: sel ? [sel] : [],
    state: sel ? 'ready' : 'none',
    note: sel ? '页面选中股(非持仓/自选全集)' : '未选中个股' };
  const parts = { holdings, paper, watchlist, selected };
  const byCode = new Map();
  for (const [name, part] of Object.entries(parts))
    for (const c of part.codes) {
      if (!byCode.has(c)) byCode.set(c, []);
      byCode.get(c).push(name);
    }
  const entries = [...byCode.entries()]
    .map(([code, sources]) => ({ code, sources }))
    .sort((a, b) => a.code < b.code ? -1 : 1);
  const seg = (name, part) => part.state === 'ready'
    ? `${name}${part.codes.length}只` : `${name}未判定(${part.state})`;
  const label = `重点名单=${entries.length}只[` +
    [seg('申报持仓', holdings), seg('模拟持仓', paper),
     '自选无真源未判定', seg('选中股', selected)].join('·') +
    '](非重点全集)';
  return { codes: entries.map(e => e.code), entries,
    sources: parts, label,
    // 自选无真源 -> 永不声称全集;三来源全 ready 也只是已接部分。
    complete: false,
    undecidedSources: Object.entries(parts)
      .filter(([, p]) => p.state !== 'ready' && p.state !== 'none')
      .map(([n]) => n) };
}
